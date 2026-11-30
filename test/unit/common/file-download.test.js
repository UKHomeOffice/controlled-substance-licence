'use strict';

jest.mock('../../../utils/file-download', () => ({ responseFile: jest.fn() }));

const { responseFile } = require('../../../utils/file-download');
const Behaviour = require('../../../apps/common/behaviours/file-download');

class Base {
  configure() {}
}

describe('file-download behaviour', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('responds with the configured file instead of continuing the request', () => {
    jest.spyOn(Base.prototype, 'configure');
    const FileDownload = Behaviour('/public/files', 'template.xlsx')(Base);
    const instance = new FileDownload();
    const req = {};
    const res = {};
    const next = jest.fn();

    instance.configure(req, res, next);

    expect(responseFile).toHaveBeenCalledWith('/public/files', 'template.xlsx', res, next);
    expect(Base.prototype.configure).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});
