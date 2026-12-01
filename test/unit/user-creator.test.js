'use strict';

const mockRequest = jest.fn();
const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };

jest.mock('hof', () => ({ model: jest.fn(() => ({ _request: mockRequest })) }));
jest.mock('hof/lib/logger', () => jest.fn(() => mockLogger));
jest.mock('../../utils/user-registration', () => ({ generateUniqueUsername: jest.fn() }));
jest.mock('../../utils/pass-generator', () => ({ generatePassword: jest.fn() }));

jest.mock('../../config.js', () => {
  const originalModule = jest.requireActual('../../config.js');
  return {
    ...originalModule,
    saveService: { protocol: 'http', host: 'rds.test', port: '5000' },
    keycloak: {
      ...originalModule.keycloak,
      tokenUrl: 'https://keycloak.test/token',
      adminUrl: 'https://keycloak.test/admin',
      adminClient: {
        clientId: 'admin-client-id',
        secret: 'admin-secret',
        defaultGroups: ['External users']
      },
      passwordPolicy: { length: 16, characterSet: 'abc123' }
    }
  };
});

const config = require('../../config');
const { generateUniqueUsername } = require('../../utils/user-registration');
const { generatePassword } = require('../../utils/pass-generator');
const UserCreator = require('../../utils/user-creator');

const originalKeycloak = JSON.parse(JSON.stringify(config.keycloak));

describe('UserCreator', () => {
  let userCreator;

  beforeEach(() => {
    config.keycloak = JSON.parse(JSON.stringify(originalKeycloak));
    userCreator = new UserCreator();
  });

  afterEach(() => {
    jest.clearAllMocks();
    mockRequest.mockReset();
  });

  describe('constructor', () => {
    it('initialises username and request attempts', () => {
      expect(userCreator.username).toBe('');
      expect(userCreator.requestAttempts).toBe(1);
      expect(userCreator.hofModel._request).toBe(mockRequest);
    });
  });

  describe('auth', () => {
    it('requests a client credentials token and returns it as bearer', async () => {
      mockRequest.mockResolvedValueOnce({ data: { access_token: 'admin-token' } });

      const result = await userCreator.auth();

      expect(result).toEqual({ bearer: 'admin-token' });
      expect(mockRequest).toHaveBeenCalledWith({
        url: 'https://keycloak.test/token',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        data: {
          grant_type: 'client_credentials',
          client_id: 'admin-client-id',
          client_secret: 'admin-secret'
        },
        method: 'POST'
      });
      expect(mockLogger.info).toHaveBeenCalledWith('Successfully retrieved access token');
    });

    it('throws if the token URL is not configured', async () => {
      config.keycloak.tokenUrl = undefined;

      await expect(userCreator.auth()).rejects.toThrow('Keycloak token URL is not defined');
      expect(mockLogger.error).toHaveBeenCalledWith('Keycloak token URL is not defined');
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it.each(['clientId', 'secret'])('throws if the admin client %s is not configured', async property => {
      config.keycloak.adminClient[property] = '';

      await expect(userCreator.auth()).rejects.toThrow(`Keycloak admin ${property} is not defined`);
      expect(mockLogger.error).toHaveBeenCalledWith(`Keycloak admin ${property} is not defined`);
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it('logs the response details and rethrows if the request fails', async () => {
      const error = new Error('Request failed');
      error.response = { status: 401, statusText: 'Unauthorized', data: { error: 'unauthorized_client' } };
      mockRequest.mockRejectedValueOnce(error);

      await expect(userCreator.auth()).rejects.toBe(error);
      expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining(
        'Error retrieving auth token: Request failed'
      ));
      expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining(
        'Cause: 401 Unauthorized, Data: {"error":"unauthorized_client"}'
      ));
    });

    it('throws a missing access token error if the response has no token', async () => {
      mockRequest.mockResolvedValueOnce({ data: {} });

      await expect(userCreator.auth()).rejects.toThrow('No access token in response');
      expect(mockLogger.error).toHaveBeenCalledWith('No access token in response');
    });

    it('rethrows request errors that have no response', async () => {
      const error = new Error('connect ECONNREFUSED');
      mockRequest.mockRejectedValueOnce(error);

      await expect(userCreator.auth()).rejects.toBe(error);
      expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining(
        'Error retrieving auth token: connect ECONNREFUSED'
      ));
    });
  });

  describe('createRequestConfig', () => {
    const userDetails = {
      username: 'acme1',
      password: 'P@ssword123',
      email: 'acme@example.com',
      companyName: 'Acme Ltd'
    };
    const authToken = { bearer: 'admin-token' };

    it('builds the Keycloak create user request', () => {
      expect(userCreator.createRequestConfig(userDetails, authToken)).toEqual({
        url: 'https://keycloak.test/admin/users',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer admin-token'
        },
        data: {
          username: 'acme1',
          enabled: true,
          email: 'acme@example.com',
          emailVerified: false,
          attributes: { 'Company name': 'Acme Ltd' },
          credentials: [{ type: 'password', value: 'P@ssword123', temporary: false }],
          groups: ['External users']
        },
        method: 'POST'
      });
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });

    it('warns but still builds the request when company name is missing', () => {
      const result = userCreator.createRequestConfig({ ...userDetails, companyName: '' }, authToken);

      expect(result.data.attributes).toEqual({ 'Company name': '' });
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Company name is missing or empty. Proceeding without setting the attribute.'
      );
    });

    it.each(['username', 'password', 'email'])('throws if %s is missing', field => {
      expect(() => userCreator.createRequestConfig({ ...userDetails, [field]: undefined }, authToken))
        .toThrow('User information missing from create user request');
      expect(mockLogger.error).toHaveBeenCalledWith('User information missing from create user request');
    });

    it('throws if the bearer token is missing', () => {
      expect(() => userCreator.createRequestConfig(userDetails, {}))
        .toThrow('Auth token undefined in create user request');
    });

    it('throws if the admin URL is not configured', () => {
      config.keycloak.adminUrl = undefined;

      expect(() => userCreator.createRequestConfig(userDetails, authToken))
        .toThrow('Keycloak admin URL undefined in create user request');
    });
  });

  describe('registerUser', () => {
    const userDetails = { email: 'acme@example.com', companyName: 'Acme Ltd', companyPostcode: 'AB1 2CD' };
    const authToken = { bearer: 'admin-token' };

    beforeEach(() => {
      generateUniqueUsername.mockReset().mockReturnValueOnce('acmeab1').mockReturnValueOnce('acmeab2');
      generatePassword.mockImplementation(async (length, chars, username) => `pw-${username}`);
    });

    it('generates credentials, creates the user and returns the created user details', async () => {
      mockRequest.mockResolvedValueOnce({});

      const result = await userCreator.registerUser(userDetails, authToken);

      expect(result).toEqual({ ...userDetails, username: 'acmeab1', password: 'pw-acmeab1' });
      expect(generateUniqueUsername).toHaveBeenCalledWith('Acme Ltd', 'AB1 2CD', '');
      expect(generatePassword).toHaveBeenCalledWith(16, 'abc123', 'acmeab1');
      expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({
        url: 'https://keycloak.test/admin/users',
        data: expect.objectContaining({
          username: 'acmeab1',
          email: 'acme@example.com',
          credentials: [{ type: 'password', value: 'pw-acmeab1', temporary: false }]
        })
      }));
      expect(mockLogger.info).toHaveBeenCalledWith('Register user attempt: 1');
      expect(mockLogger.info).toHaveBeenCalledWith('User registered successfully');
    });

    it('regenerates the username and retries when the username already exists', async () => {
      const conflict = new Error('Conflict');
      conflict.status = 409;
      conflict.response = { data: { errorMessage: 'User exists with same username' } };
      mockRequest.mockRejectedValueOnce(conflict).mockResolvedValueOnce({});

      const result = await userCreator.registerUser(userDetails, authToken);

      expect(result).toEqual({ ...userDetails, username: 'acmeab2', password: 'pw-acmeab2' });
      expect(mockRequest).toHaveBeenCalledTimes(2);
      expect(generateUniqueUsername).toHaveBeenNthCalledWith(2, 'Acme Ltd', 'AB1 2CD', 'acmeab1');
      expect(userCreator.requestAttempts).toBe(2);
      expect(mockLogger.warn).toHaveBeenCalledWith('User exists with generated username: regenerate and retry...');
      expect(mockLogger.info).toHaveBeenCalledWith('Register user attempt: 2');
    });

    it('does not retry a 409 conflict for a reason other than the username', async () => {
      const conflict = new Error('Conflict');
      conflict.status = 409;
      conflict.response = { data: { errorMessage: 'User exists with same email' } };
      mockRequest.mockRejectedValueOnce(conflict);

      await expect(userCreator.registerUser(userDetails, authToken)).rejects.toBe(conflict);
      expect(mockRequest).toHaveBeenCalledTimes(1);
    });

    it('logs and rethrows other request errors', async () => {
      const error = new Error('Server error');
      error.status = 500;
      mockRequest.mockRejectedValueOnce(error);

      await expect(userCreator.registerUser(userDetails, authToken)).rejects.toBe(error);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Error registering new user: message: Server error')
      );
    });

    it('throws without sending a request if the generated request config is invalid', async () => {
      await expect(userCreator.registerUser(userDetails, {}))
        .rejects.toThrow('Auth token undefined in create user request');
      expect(mockRequest).not.toHaveBeenCalled();
    });
  });

  describe('addUserToApplicants', () => {
    it('creates an applicant record and returns the applicant id', async () => {
      mockRequest.mockResolvedValueOnce({ data: [{ applicant_id: 42 }] });

      const result = await userCreator.addUserToApplicants({ username: 'acmeab1' });

      expect(result).toBe(42);
      expect(mockRequest).toHaveBeenCalledWith({
        url: 'http://rds.test:5000/applicants',
        method: 'POST',
        data: { username: 'acmeab1' }
      });
    });

    it('throws if the username is missing', async () => {
      await expect(userCreator.addUserToApplicants({})).rejects.toThrow(
        'Username missing from create applicant config'
      );
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it('throws if the response does not contain an applicant id', async () => {
      mockRequest.mockResolvedValueOnce({ data: [] });

      await expect(userCreator.addUserToApplicants({ username: 'acmeab1' })).rejects.toThrow(
        'Applicant id not received in response []'
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Error adding user to applicants:  message: Applicant id not received in response []')
      );
    });

    it('logs and rethrows request errors', async () => {
      const error = new Error('connect ECONNREFUSED');
      mockRequest.mockRejectedValueOnce(error);

      await expect(userCreator.addUserToApplicants({ username: 'acmeab1' })).rejects.toBe(error);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Error adding user to applicants:  message: connect ECONNREFUSED')
      );
    });
  });
});
