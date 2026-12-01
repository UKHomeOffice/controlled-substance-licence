'use strict';

const path = require('node:path');

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.mock('hof/lib/logger', () => jest.fn(() => mockLogger));

const { responseFile } = require('../../utils/file-download');

const appRoot = path.resolve(__dirname, '../..');

describe('responseFile', () => {
  let res;
  let next;

  beforeEach(() => {
    res = { download: jest.fn() };
    next = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('downloads the file resolved from the app root with the given file name', async () => {
    await responseFile('/public/files', 'guide.pdf', res, next);

    expect(res.download).toHaveBeenCalledWith(
      path.join(appRoot, 'public/files/guide.pdf'),
      'guide.pdf',
      expect.any(Function)
    );
  });

  it('does not call next when the download succeeds', async () => {
    res.download.mockImplementation((filePath, fileName, callback) => callback());

    await responseFile('/public/files', 'guide.pdf', res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockLogger.error).not.toHaveBeenCalled();
  });

  it('logs and passes download errors to next', async () => {
    const err = Object.assign(new Error('File not found'), { status: 404 });
    res.download.mockImplementation((filePath, fileName, callback) => callback(err));

    await responseFile('/public/files', 'missing.pdf', res, next);

    expect(mockLogger.error).toHaveBeenCalledWith('Error occurred on file download. Cause: 404 - File not found');
    expect(next).toHaveBeenCalledWith(err);
  });

  it('logs and passes unexpected errors to next', async () => {
    const error = new Error('download is broken');
    res.download.mockImplementation(() => {
      throw error;
    });

    await responseFile('/public/files', 'guide.pdf', res, next);

    expect(mockLogger.error).toHaveBeenCalledWith('Unexpected error occurred: download is broken');
    expect(next).toHaveBeenCalledWith(error);
  });
});
