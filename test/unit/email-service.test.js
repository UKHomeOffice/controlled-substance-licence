'use strict';

const mockSendEmail = jest.fn();
const mockPrepareUpload = jest.fn();

jest.mock('notifications-node-client', () => ({
  NotifyClient: jest.fn(() => ({ sendEmail: mockSendEmail, prepareUpload: mockPrepareUpload }))
}));

jest.mock('../../config.js', () => {
  const originalModule = jest.requireActual('../../config.js');
  return {
    ...originalModule,
    govukNotify: {
      ...originalModule.govukNotify,
      notifyApiKey: 'test-notify-key',
      replyToId: 'reply-to-id'
    }
  };
});

const { NotifyClient } = require('notifications-node-client');
const { sendEmail, prepareUpload } = require('../../utils/email-service');

describe('email-service', () => {
  afterEach(() => {
    mockSendEmail.mockReset();
  });

  it('creates the Notify client with the configured API key', () => {
    expect(NotifyClient).toHaveBeenCalledWith('test-notify-key');
  });

  it('exposes the Notify client prepareUpload function', () => {
    expect(prepareUpload).toBe(mockPrepareUpload);
  });

  describe('sendEmail', () => {
    it('sends the email with personalisation and the configured reply-to id', async () => {
      mockSendEmail.mockResolvedValueOnce({});
      const personalisation = { name: 'Jane' };

      await sendEmail('template-1', 'jane@example.com', personalisation);

      expect(mockSendEmail).toHaveBeenCalledWith('template-1', 'jane@example.com', {
        personalisation,
        emailReplyToId: 'reply-to-id'
      });
    });

    it('throws a descriptive error if Notify fails to send', async () => {
      const error = new Error('Request failed');
      error.response = { status: 400, data: { errors: [{ message: 'email_address Not a valid email address' }] } };
      mockSendEmail.mockRejectedValueOnce(error);

      await expect(sendEmail('template-1', 'bad', {})).rejects.toThrow(
        'GovUK Notify failed to send email: 400 - Request failed; ' +
        'Cause: {"errors":[{"message":"email_address Not a valid email address"}]}'
      );
    });
  });
});
