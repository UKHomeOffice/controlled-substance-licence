jest.mock('hof', () => ({
  model: jest.fn(() => ({
    _request: jest.fn()
  }))
}));

jest.mock('../../config.js', () => {
  const originalModule = jest.requireActual('../../config.js');
  return {
    ...originalModule,
    keycloak: {
      ...originalModule.keycloak,
      tokenUrl: 'https://keycloak.test/token',
      logoutUrl: 'https://keycloak.test/logout',
      keycloakPublicKey: 'test-public-key',
      userAuthClient: {
        clientId: 'test-client-id',
        secret: 'test-client-secret',
        allowedUserRole: 'csl-user'
      }
    }
  };
});

const auth = require('../../utils/auth');
const hofModel = require('hof').model.mock.results[0].value;

const encodePayload = payload => Buffer.from(JSON.stringify(payload)).toString('base64url');

jest.mock('node:crypto', () => ({
  createVerify: jest.fn(() => ({
    update: jest.fn(),
    end: jest.fn(),
    verify: jest.fn(() => false)
  }))
}));

const mockRequest = {
  log: jest.fn()
};

auth.setReq(mockRequest);

describe('Auth Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('validateAccessToken', () => {
    it('should return false with reason "missing" if access token is not provided', () => {
      const result = auth.validateAccessToken(null);
      expect(result).toEqual({ isAccessTokenValid: false, invalidTokenReason: 'missing' });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'No access token provided');
    });

    it('should return false with reason "invalid" if token is not verified', () => {
      require('node:crypto').createVerify.mockImplementation(() => ({
        update: jest.fn(),
        end: jest.fn(),
        verify: jest.fn(() => false) // Simulate invalid token
      }));
      const result = auth.validateAccessToken('invalid.token');
      expect(result).toEqual({ isAccessTokenValid: false, invalidTokenReason: 'invalid' });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'Invalid access token');
    });

    it('should return false with reason "expired" if token is expired', () => {
      require('node:crypto').createVerify.mockImplementation(() => ({
        update: jest.fn(),
        end: jest.fn(),
        verify: jest.fn(() => true) // Simulate valid token
      }));

      const expiredToken = Buffer.from(
        JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 10 }) // Expired 10 seconds ago
      ).toString('base64url');
      const token = `header.${expiredToken}.signature`;

      const result = auth.validateAccessToken(token);
      expect(result).toEqual({ isAccessTokenValid: false, invalidTokenReason: 'expired' });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'Access token has expired');
    });

    it('should return true if token is valid and not expired', () => {
      require('node:crypto').createVerify.mockImplementation(() => ({
        update: jest.fn(),
        end: jest.fn(),
        verify: jest.fn(() => true) // Simulate valid token
      }));

      const validToken = Buffer.from(
        JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }) // Expires in 1 hour
      ).toString('base64url');
      const token = `header.${validToken}.signature`;

      const result = auth.validateAccessToken(token);
      expect(result).toEqual({ isAccessTokenValid: true });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'JWT successfully validated');
    });

    it('should return true if token is valid and has no exp claim', () => {
      require('node:crypto').createVerify.mockImplementation(() => ({
        update: jest.fn(),
        end: jest.fn(),
        verify: jest.fn(() => true)
      }));

      const result = auth.validateAccessToken(`header.${encodePayload({ sub: 'user' })}.signature`);
      expect(result).toEqual({ isAccessTokenValid: true });
    });

    it('should return reason "invalid" if token does not have three parts', () => {
      const result = auth.validateAccessToken('header.payload');
      expect(result).toEqual({ isAccessTokenValid: false, invalidTokenReason: 'invalid' });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'Invalid JWT format');
      expect(require('node:crypto').createVerify).not.toHaveBeenCalled();
    });

    it('should verify the RS256 signature against the configured public key', () => {
      const verifier = {
        update: jest.fn(),
        end: jest.fn(),
        verify: jest.fn(() => false)
      };
      require('node:crypto').createVerify.mockImplementation(() => verifier);

      const result = auth.validateAccessToken('header.payload.signature');

      expect(result).toEqual({ isAccessTokenValid: false, invalidTokenReason: 'invalid' });
      expect(require('node:crypto').createVerify).toHaveBeenCalledWith('RSA-SHA256');
      expect(verifier.update).toHaveBeenCalledWith('header.payload');
      expect(verifier.end).toHaveBeenCalled();
      expect(verifier.verify).toHaveBeenCalledWith(
        '-----BEGIN PUBLIC KEY-----\ntest-public-key\n-----END PUBLIC KEY-----',
        'signature',
        'base64url'
      );
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'JWT signature validation failed');
    });

    it('should return reason "invalid" if signature verification throws', () => {
      require('node:crypto').createVerify.mockImplementation(() => ({
        update: jest.fn(),
        end: jest.fn(),
        verify: jest.fn(() => {
          throw new Error('bad key');
        })
      }));

      const result = auth.validateAccessToken('header.payload.signature');

      expect(result).toEqual({ isAccessTokenValid: false, invalidTokenReason: 'invalid' });
      expect(mockRequest.log).toHaveBeenCalledWith('error', 'JWT validation failed: Error: bad key');
    });
  });

  describe('getTokens', () => {
    it('should request tokens using the password grant and return the response data', async () => {
      const tokens = { access_token: 'access', refresh_token: 'refresh' };
      hofModel._request.mockResolvedValueOnce({ data: tokens });

      const result = await auth.getTokens('user', 'pass');

      expect(result).toEqual(tokens);
      expect(hofModel._request).toHaveBeenCalledWith({
        url: 'https://keycloak.test/token',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: {
          client_id: 'test-client-id',
          client_secret: 'test-client-secret',
          username: 'user',
          password: 'pass',
          grant_type: 'password'
        }
      });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'Successfully fetched tokens from Keycloak');
    });

    it('should throw and log an error built from the Keycloak response', async () => {
      const error = new Error('Request failed');
      error.response = {
        status: 401,
        statusText: 'Unauthorized',
        data: { error_description: 'Invalid user credentials' }
      };
      hofModel._request.mockRejectedValueOnce(error);

      await expect(auth.getTokens('user', 'wrong')).rejects.toThrow(
        '401 - Unauthorized: Invalid user credentials'
      );
      expect(mockRequest.log).toHaveBeenCalledWith(
        'error',
        'Failed to fetch tokens from Keycloak\', 401 - Unauthorized: Invalid user credentials'
      );
    });

    it('should fall back to the error status and message when there is no response', async () => {
      const error = new Error('connect ECONNREFUSED');
      error.status = 503;
      hofModel._request.mockRejectedValueOnce(error);

      await expect(auth.getTokens('user', 'pass')).rejects.toThrow(
        '503 - Unknown Status Text: connect ECONNREFUSED'
      );
    });
  });

  describe('getFreshTokens', () => {
    it('should return null if no refresh token is provided', async () => {
      const result = await auth.getFreshTokens(null);
      expect(result).toBeNull();
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'No refresh token provided');
      expect(hofModel._request).not.toHaveBeenCalled();
    });

    it('should request new tokens using the refresh token grant and return them', async () => {
      const tokens = { access_token: 'new-access', refresh_token: 'new-refresh' };
      hofModel._request.mockResolvedValueOnce({ data: tokens });

      const result = await auth.getFreshTokens('old-refresh');

      expect(result).toEqual(tokens);
      expect(hofModel._request).toHaveBeenCalledWith({
        url: 'https://keycloak.test/token',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: {
          client_id: 'test-client-id',
          client_secret: 'test-client-secret',
          refresh_token: 'old-refresh',
          grant_type: 'refresh_token'
        }
      });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'Successfully refreshed tokens from Keycloak');
    });

    it.each([
      ['access token', { refresh_token: 'new-refresh' }],
      ['refresh token', { access_token: 'new-access' }]
    ])('should return null if the response is missing the %s', async (_, data) => {
      hofModel._request.mockResolvedValueOnce({ data });

      const result = await auth.getFreshTokens('old-refresh');

      expect(result).toBeNull();
      expect(mockRequest.log).toHaveBeenCalledWith('error', 'No data returned from Keycloak');
    });

    it('should log the response data and return null if the request fails', async () => {
      const error = new Error('Request failed');
      error.response = { data: { error: 'invalid_grant' } };
      hofModel._request.mockRejectedValueOnce(error);

      const result = await auth.getFreshTokens('old-refresh');

      expect(result).toBeNull();
      expect(mockRequest.log).toHaveBeenCalledWith(
        'error',
        'Failed to refresh tokens from Keycloak: {"error":"invalid_grant"}'
      );
    });

    it('should log the error message if the failed request has no response', async () => {
      hofModel._request.mockRejectedValueOnce(new Error('timeout'));

      await auth.getFreshTokens('old-refresh');

      expect(mockRequest.log).toHaveBeenCalledWith('error', 'Failed to refresh tokens from Keycloak: "timeout"');
    });
  });

  describe('logout', () => {
    it('should post to the logout endpoint and return the response data', async () => {
      hofModel._request.mockResolvedValueOnce({ data: { ok: true } });

      const result = await auth.logout();

      expect(result).toEqual({ ok: true });
      expect(hofModel._request).toHaveBeenCalledWith({ url: 'https://keycloak.test/logout', method: 'POST' });
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'Successfully logged out from Keycloak');
    });

    it('should log the response data and return null if the request fails', async () => {
      const error = new Error('Request failed');
      error.response = { data: { error: 'invalid_session' } };
      hofModel._request.mockRejectedValueOnce(error);

      const result = await auth.logout();

      expect(result).toBeNull();
      expect(mockRequest.log).toHaveBeenCalledWith(
        'error',
        'Failed to log out from Keycloak: {"error":"invalid_session"}'
      );
    });

    it('should log the error message if the failed request has no response', async () => {
      hofModel._request.mockRejectedValueOnce(new Error('timeout'));

      expect(await auth.logout()).toBeNull();
      expect(mockRequest.log).toHaveBeenCalledWith('error', 'Failed to log out from Keycloak: "timeout"');
    });
  });

  describe('authorisedUserRole', () => {
    it('should return false if no access token is provided', () => {
      const result = auth.authorisedUserRole(null);
      expect(result).toBe(false);
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'No token provided');
    });

    it('should return true if the user has the allowed role', () => {
      const token = `header.${encodePayload({ realm_access: { roles: ['other', 'csl-user'] } })}.signature`;

      expect(auth.authorisedUserRole(token)).toBe(true);
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'User is authorised');
    });

    it.each([
      ['does not have the allowed role', { realm_access: { roles: ['other'] } }],
      ['has no realm roles', {}]
    ])('should return false if the user %s', (_, payload) => {
      const token = `header.${encodePayload(payload)}.signature`;

      expect(auth.authorisedUserRole(token)).toBe(false);
      expect(mockRequest.log).toHaveBeenCalledWith('info', 'User is not authorised');
    });
  });
});
