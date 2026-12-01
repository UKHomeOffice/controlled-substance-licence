'use strict';

const mockPdfHandlers = {};
const mockPdfConverter = {
  on: jest.fn((event, handler) => {
    mockPdfHandlers[event] = handler;
  }),
  createBaseConfig: jest.fn(),
  generatePdf: jest.fn()
};
const mockUpload = { save: jest.fn(), toJSON: jest.fn(), auth: jest.fn() };
const mockUserCreator = { auth: jest.fn(), registerUser: jest.fn(), addUserToApplicants: jest.fn() };

jest.mock('../../../utils/pdf-converter', () => jest.fn(() => mockPdfConverter));
jest.mock('../../../utils/file-upload', () => jest.fn(() => mockUpload));
jest.mock('../../../utils/user-creator', () => jest.fn(() => mockUserCreator));
jest.mock('../../../utils/icasework', () => ({ setReq: jest.fn(), createCase: jest.fn() }));
jest.mock('../../../utils/icasework/build-case-data', () => jest.fn());
jest.mock('../../../utils/email-service', () => ({ sendEmail: jest.fn(), prepareUpload: jest.fn() }));
jest.mock('../../../config.js', () => {
  const originalModule = jest.requireActual('../../../config.js');
  return {
    ...originalModule,
    govukNotify: {
      ...originalModule.govukNotify,
      emailTemplates: {
        registrationUserConfirmation: 'registration-template-id',
        registrationPassword: 'password-template-id'
      }
    }
  };
});

const FileUpload = require('../../../utils/file-upload');
const iCasework = require('../../../utils/icasework');
const buildCaseData = require('../../../utils/icasework/build-case-data');
const { sendEmail, prepareUpload } = require('../../../utils/email-service');
const Behaviour = require('../../../apps/registration/behaviours/submit-request');

class Base {
  locals() {}
  successHandler() {}
}

describe('registration submit-request behaviour', () => {
  const registeredUser = {
    email: 'acme@example.com',
    companyName: 'Acme Ltd',
    companyPostcode: 'AB1 2CD',
    username: 'acmeab1',
    password: 'Secret123!'
  };
  let session;
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    session = {
      email: 'acme@example.com',
      'company-name': 'Acme Ltd',
      'licence-holder-postcode': 'AB1 2CD'
    };
    req = {
      sessionID: 'session-123',
      log: jest.fn(),
      sessionModel: {
        get: jest.fn(key => session[key]),
        set: jest.fn((key, value) => {
          session[key] = value;
        })
      }
    };
    res = {};
    next = jest.fn();

    jest.spyOn(Base.prototype, 'locals').mockReturnValue({ rows: [] });
    jest.spyOn(Base.prototype, 'successHandler').mockReturnValue('success');

    mockPdfConverter.createBaseConfig.mockReturnValue({ licenceLabel: 'Registration' });
    mockPdfConverter.generatePdf.mockReset()
      .mockResolvedValueOnce('business-pdf')
      .mockResolvedValueOnce('applicant-pdf');
    mockUpload.save.mockResolvedValue();
    mockUpload.toJSON.mockReturnValue({ url: 'https://fv.test/file/generate-link/business' });
    mockUpload.auth.mockResolvedValue({ bearer: 'fv-token' });
    mockUserCreator.auth.mockResolvedValue({ bearer: 'admin-token' });
    mockUserCreator.registerUser.mockResolvedValue(registeredUser);
    mockUserCreator.addUserToApplicants.mockResolvedValue(77);
    buildCaseData.mockReturnValue({ Type: '47400' });
    iCasework.createCase.mockResolvedValue({ caseid: 'REF-001' });
    prepareUpload.mockReturnValue('applicant-pdf-link');
    sendEmail.mockReset().mockResolvedValue();

    const SubmitRequest = Behaviour(Base);
    instance = new SubmitRequest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('creates the user, creates the case and sends the confirmation and password emails', async () => {
    let userDetailsAtRegistration;
    mockUserCreator.registerUser.mockImplementation(async details => {
      userDetailsAtRegistration = { ...details };
      return registeredUser;
    });

    const result = await instance.successHandler(req, res, next);

    expect(result).toBe('success');
    expect(next).not.toHaveBeenCalled();
    expect(mockPdfConverter.generatePdf).toHaveBeenNthCalledWith(
      1, req, res, { rows: [] }, { licenceLabel: 'Registration' }, []
    );
    expect(mockPdfConverter.generatePdf).toHaveBeenNthCalledWith(
      2, req, res, { rows: [] }, { licenceLabel: 'Registration' }, null
    );
    expect(FileUpload).toHaveBeenCalledWith(expect.objectContaining({
      name: 'session-123.pdf',
      data: 'business-pdf',
      mimetype: 'application/pdf'
    }));
    expect(userDetailsAtRegistration).toEqual(
      { email: 'acme@example.com', companyName: 'Acme Ltd', companyPostcode: 'AB1 2CD' }
    );
    expect(mockUserCreator.registerUser).toHaveBeenCalledWith(expect.any(Object), { bearer: 'admin-token' });
    expect(mockUserCreator.addUserToApplicants).toHaveBeenCalledWith(registeredUser);
    expect(session['applicant-id']).toBe(77);
    expect(session['applicant-username']).toBe('acmeab1');
    expect(buildCaseData).toHaveBeenCalledWith(
      req,
      expect.objectContaining({ url: 'https://fv.test/file/generate-link/business' }),
      [],
      'fv-token'
    );
    expect(iCasework.setReq).toHaveBeenCalledWith(req);
    expect(session.referenceNumber).toBe('REF-001');
    expect(prepareUpload).toHaveBeenCalledWith('applicant-pdf');
    expect(sendEmail).toHaveBeenNthCalledWith(1, 'registration-template-id', 'acme@example.com', {
      referenceNumber: 'REF-001',
      applicantSubmissionLink: 'applicant-pdf-link',
      username: 'acmeab1'
    });
    expect(sendEmail).toHaveBeenNthCalledWith(2, 'password-template-id', 'acme@example.com', {
      password: 'Secret123!'
    });
    expect(Base.prototype.successHandler).toHaveBeenCalledWith(req, res, next);
  });

  it('creates the user before building the case so the applicant id is available', async () => {
    await instance.successHandler(req, res, next);

    expect(mockUserCreator.addUserToApplicants.mock.invocationCallOrder[0])
      .toBeLessThan(buildCaseData.mock.invocationCallOrder[0]);
  });

  it('logs PDF converter success and failure events', async () => {
    await instance.successHandler(req, res, next);

    mockPdfHandlers.success();
    expect(req.log).toHaveBeenCalledWith('info', 'PDF generation succeeded');

    mockPdfHandlers.fail(new Error('timeout'), null, {}, 504, 3000);
    expect(req.log).toHaveBeenCalledWith('error', expect.stringContaining('PDF generation failed: message: timeout'));
  });

  describe('failures', () => {
    const expectStoppedWith = message => {
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ message }));
      expect(req.log).toHaveBeenCalledWith('error', message);
      expect(Base.prototype.successHandler).not.toHaveBeenCalled();
    };

    it('stops if PDF generation fails', async () => {
      mockPdfConverter.generatePdf.mockReset().mockRejectedValue(new Error('pdf down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to generate PDF data: Error: pdf down');
      expect(FileUpload).not.toHaveBeenCalled();
    });

    it('stops if the registration PDF upload fails', async () => {
      mockUpload.save.mockRejectedValue(new Error('vault down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to upload registration submission PDF: Error: vault down');
      expect(mockUserCreator.auth).not.toHaveBeenCalled();
    });

    it.each([
      ['fetching the admin token', 'auth'],
      ['registering the user', 'registerUser'],
      ['adding the user to applicants', 'addUserToApplicants']
    ])('stops if %s fails', async (_, method) => {
      mockUserCreator[method].mockRejectedValue(new Error('keycloak down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to create new user: Error: keycloak down');
      expect(session).not.toHaveProperty('applicant-id');
      expect(mockUpload.auth).not.toHaveBeenCalled();
    });

    it('stops if fetching the file-vault auth token fails', async () => {
      mockUpload.auth.mockRejectedValue(new Error('keycloak down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to fetch authToken: Error: keycloak down');
      expect(buildCaseData).not.toHaveBeenCalled();
    });

    it('stops if creating the iCasework case fails', async () => {
      iCasework.createCase.mockRejectedValue(new Error('icasework down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to get Reference number from iCasework: icasework down');
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('stops without sending the password if the confirmation email fails', async () => {
      sendEmail.mockRejectedValueOnce(new Error('notify down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to send Registration confirmation email: Error: notify down');
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it('stops if the password email fails', async () => {
      sendEmail.mockResolvedValueOnce().mockRejectedValueOnce(new Error('notify down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to send Password email: Error: notify down');
      expect(sendEmail).toHaveBeenCalledTimes(2);
    });
  });
});
