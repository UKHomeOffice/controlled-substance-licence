'use strict';

const crypto = require('node:crypto');

const mockRequest = jest.fn();

jest.mock('hof/model', () => jest.fn().mockImplementation(() => ({ _request: mockRequest })));

jest.mock('../../../config.js', () => {
  const originalModule = jest.requireActual('../../../config.js');
  return {
    ...originalModule,
    icasework: {
      apiKey: 'test-api-key',
      apiSecret: 'test-api-secret',
      url: 'https://icasework.test/api',
      db: 'testdb'
    }
  };
});

const config = require('../../../config');
const { createCase, setReq } = require('../../../utils/icasework');

const decodeSegment = segment => JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));

describe('utils/icasework', () => {
  const caseData = { Type: '47400', Format: 'json' };
  const tokenResponse = { data: { access_token: 'access-123' } };
  const caseResponse = { data: { createcaseresponse: { caseid: 'case-456' } } };
  let req;

  beforeEach(() => {
    req = { log: jest.fn() };
    jest.useFakeTimers().setSystemTime(new Date('2025-06-01T10:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
    mockRequest.mockReset();
  });

  describe('createCase', () => {
    // Must run before setReq is first called, as the request object is module state
    it('throws when setReq has not been called', async () => {
      await expect(createCase(caseData)).rejects.toThrow(
        'Request object is not set. Use setReq() to set it.'
      );
      expect(mockRequest).not.toHaveBeenCalled();
    });

    describe('when the request object is set', () => {
      beforeEach(() => {
        setReq(req);
      });

      it('fetches a token then creates the case, returning the createcaseresponse', async () => {
        mockRequest
          .mockResolvedValueOnce(tokenResponse)
          .mockResolvedValueOnce(caseResponse);

        const result = await createCase(caseData);

        expect(result).toEqual({ caseid: 'case-456' });
        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(mockRequest).toHaveBeenNthCalledWith(1, {
          url: 'https://icasework.test/api/token?db=testdb',
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          data: {
            assertion: expect.any(String),
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer'
          }
        });
        expect(mockRequest).toHaveBeenNthCalledWith(2, {
          url: 'https://icasework.test/api/createcase?db=testdb',
          method: 'POST',
          headers: {
            Authorization: 'Bearer access-123',
            'Content-Type': 'application/json'
          },
          data: caseData
        });
        expect(req.log).toHaveBeenCalledWith('info', 'Successfully fetched tokens from iCasework');
      });

      it('sends a valid HS256-signed JWT assertion to the token endpoint', async () => {
        mockRequest
          .mockResolvedValueOnce(tokenResponse)
          .mockResolvedValueOnce(caseResponse);

        await createCase(caseData);

        const { assertion } = mockRequest.mock.calls[0][0].data;
        const [header, payload, signature] = assertion.split('.');
        const now = Math.floor(new Date('2025-06-01T10:00:00Z').getTime() / 1000);

        expect(assertion).not.toMatch(/[+/=]/);
        expect(decodeSegment(header)).toEqual({ alg: 'HS256', typ: 'JWT' });
        expect(decodeSegment(payload)).toEqual({
          iss: 'test-api-key',
          aud: 'https://icasework.test/api/token?db=testdb',
          iat: now,
          exp: now + 300
        });
        expect(signature).toBe(
          crypto.createHmac('sha256', 'test-api-secret').update(`${header}.${payload}`).digest('base64url')
        );
      });

      it('omits the db query parameter when it is not configured', async () => {
        const originalDb = config.icasework.db;
        config.icasework.db = undefined;
        mockRequest
          .mockResolvedValueOnce(tokenResponse)
          .mockResolvedValueOnce(caseResponse);

        try {
          await createCase(caseData);
        } finally {
          config.icasework.db = originalDb;
        }

        expect(mockRequest.mock.calls[0][0].url).toBe('https://icasework.test/api/token');
        expect(mockRequest.mock.calls[1][0].url).toBe('https://icasework.test/api/createcase');
      });

      it('throws when the token response has no access token', async () => {
        mockRequest.mockResolvedValueOnce({ data: {} });

        await expect(createCase(caseData)).rejects.toThrow(
          'Failed to create case in iCasework:  Failed to fetch tokens from iCasework:  ' +
          'Access token not found in response; ; '
        );
        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(req.log).not.toHaveBeenCalled();
      });

      it('includes iCasework error headers and status when the token request fails', async () => {
        const error = new Error('Request failed');
        error.response = {
          status: 401,
          headers: {
            'x-application-error-code': 'E123',
            'x-application-error-info': 'Invalid assertion'
          }
        };
        mockRequest.mockRejectedValueOnce(error);

        const promise = createCase(caseData);

        await expect(promise).rejects.toThrow('Failed to fetch tokens from iCasework: 401 - Request failed;');
        await expect(promise).rejects.toThrow(/ERROR CODE: E123[\s\S]*ERROR INFO: Invalid assertion/);
      });

      it('includes response data error with tokens redacted when the create case request fails', async () => {
        const error = new Error('Bad request');
        error.response = {
          status: 400,
          data: { error: 'Could not load https://files.test/vault/1?token=secret-1&x=1 or /vault/2?token=secret-2' }
        };
        mockRequest
          .mockResolvedValueOnce(tokenResponse)
          .mockRejectedValueOnce(error);

        const promise = createCase(caseData);

        await expect(promise).rejects.toThrow(
          'Failed to create case in iCasework: 400 - Bad request; Cause: Could not load ' +
          'https://files.test/vault/1?token=**REDACTED**&x=1 or /vault/2?token=**REDACTED**'
        );
        await expect(promise).rejects.not.toThrow(/secret-/);
      });

      it('returns only the error message when the error has no response details', async () => {
        mockRequest
          .mockResolvedValueOnce(tokenResponse)
          .mockRejectedValueOnce(new Error('socket hang up'));

        await expect(createCase(caseData)).rejects.toThrow(
          'Failed to create case in iCasework:  socket hang up; '
        );
      });

      it('throws when the create case response has no case ID', async () => {
        mockRequest
          .mockResolvedValueOnce(tokenResponse)
          .mockResolvedValueOnce({ data: { createcaseresponse: {} } });

        await expect(createCase(caseData)).rejects.toThrow(
          'Failed to create case in iCasework:  Case ID not found in response; '
        );
      });
    });
  });
});
