'use strict';

const FormData = require('form-data');

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.mock('hof/lib/logger', () => jest.fn(() => mockLogger));

jest.mock('../../config.js', () => {
  const originalModule = jest.requireActual('../../config.js');
  return {
    ...originalModule,
    upload: { ...originalModule.upload, hostname: 'http://filevault.test' },
    keycloak: {
      ...originalModule.keycloak,
      tokenUrl: 'https://keycloak.test/token',
      fileVault: {
        username: 'fv-user',
        password: 'fv-pass',
        clientId: 'fv-client',
        secret: 'fv-secret'
      }
    }
  };
});

const config = require('../../config');
const UploadModel = require('../../utils/file-upload');

const originalUpload = { ...config.upload };
const originalKeycloak = JSON.parse(JSON.stringify(config.keycloak));

describe('UploadModel', () => {
  let model;

  beforeEach(() => {
    config.upload = { ...originalUpload };
    config.keycloak = JSON.parse(JSON.stringify(originalKeycloak));
    model = new UploadModel({
      name: 'licence.pdf',
      mimetype: 'application/pdf',
      data: Buffer.from('file-contents')
    });
    jest.spyOn(model, 'request');
    jest.spyOn(model, '_request');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('assigns a unique uuid id on creation', () => {
    const other = new UploadModel();

    expect(model.get('id')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(other.get('id')).not.toBe(model.get('id'));
  });

  describe('save', () => {
    it('posts the file as multipart form data to file-vault', async () => {
      model.request.mockResolvedValueOnce({ url: 'http://filevault.test/file/abc123?token=xyz' });

      await model.save();

      const reqConf = model.request.mock.calls[0][0];
      expect(reqConf).toMatchObject({
        protocol: 'http:',
        hostname: 'filevault.test',
        pathname: '/file',
        method: 'POST',
        headers: { 'content-type': expect.stringMatching(/^multipart\/form-data; boundary=/) }
      });
      expect(reqConf.data).toBeInstanceOf(FormData);

      const body = reqConf.data.getBuffer().toString();
      expect(body).toContain('name="document"; filename="licence.pdf"');
      expect(body).toContain('Content-Type: application/pdf');
      expect(body).toContain('file-contents');
    });

    it('stores a generate-link url without query string and removes the file data', async () => {
      model.request.mockResolvedValueOnce({ url: 'http://filevault.test/file/abc123?token=xyz' });

      await model.save();

      expect(model.get('url')).toBe('http://filevault.test/file/generate-link/abc123');
      expect(model.get('data')).toBeUndefined();
      expect(mockLogger.info).toHaveBeenCalledWith('Received response from file-vault with keys: url');
    });

    it('throws without a request if the file-vault hostname is not configured', async () => {
      config.upload.hostname = undefined;

      await expect(model.save()).rejects.toThrow('File-vault hostname is not defined');
      expect(model.request).not.toHaveBeenCalled();
    });

    it.each([
      ['null', null],
      ['an empty object', {}],
      ['a non-object', 'ok']
    ])('throws if file-vault responds with %s', async (_, response) => {
      model.request.mockResolvedValueOnce(response);

      await expect(model.save()).rejects.toThrow(
        'File upload failed: Received empty or invalid response from file-vault'
      );
      expect(model.get('data')).toBeDefined();
    });

    it('throws if file-vault does not return a url', async () => {
      model.request.mockResolvedValueOnce({ id: 'abc123' });

      await expect(model.save()).rejects.toThrow('File upload failed: Did not receive a URL from file-vault');
    });

    it('logs and wraps request errors', async () => {
      model.request.mockRejectedValueOnce(new Error('socket hang up'));

      await expect(model.save()).rejects.toThrow('File upload failed: socket hang up');
      expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining('File upload failed: socket hang up'));
    });
  });

  describe('auth', () => {
    it('requests a password grant token for file-vault and returns it as bearer', async () => {
      model._request.mockResolvedValueOnce({ data: { access_token: 'fv-token' } });

      const result = await model.auth();

      expect(result).toEqual({ bearer: 'fv-token' });
      expect(model._request).toHaveBeenCalledWith({
        url: 'https://keycloak.test/token',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        data: {
          username: 'fv-user',
          password: 'fv-pass',
          grant_type: 'password',
          client_id: 'fv-client',
          client_secret: 'fv-secret'
        },
        method: 'POST'
      });
    });

    it('throws if the token URL is not configured', async () => {
      config.keycloak.tokenUrl = undefined;

      await expect(model.auth()).rejects.toThrow('Keycloak token URL is not defined');
      expect(model._request).not.toHaveBeenCalled();
    });

    it.each(['clientId', 'secret', 'username', 'password'])('throws if file-vault %s is not configured', async prop => {
      config.keycloak.fileVault[prop] = '';

      await expect(model.auth()).rejects.toThrow(`Keycloak ${prop} is not defined`);
      expect(mockLogger.error).toHaveBeenCalledWith(`Keycloak ${prop} is not defined`);
      expect(model._request).not.toHaveBeenCalled();
    });

    it('throws an error including response details if the token request fails', async () => {
      const error = new Error('Request failed');
      error.response = { status: 401, statusText: 'Unauthorized', data: { error: 'invalid_grant' } };
      model._request.mockRejectedValueOnce(error);

      const promise = model.auth();

      await expect(promise).rejects.toThrow('Error occurred: Request failed');
      await expect(promise).rejects.toThrow('Cause: 401 Unauthorized, Data: {"error":"invalid_grant"}');
    });

    it('throws a missing access token error if the response has no token', async () => {
      model._request.mockResolvedValueOnce({ data: {} });

      await expect(model.auth()).rejects.toThrow('Error occurred: No access token in response');
    });

    it('throws a wrapped error if the token request fails without a response', async () => {
      model._request.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

      await expect(model.auth()).rejects.toThrow('Error occurred: connect ECONNREFUSED');
    });
  });
});
