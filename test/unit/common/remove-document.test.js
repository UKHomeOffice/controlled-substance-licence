'use strict';

const Behaviour = require('../../../apps/common/behaviours/remove-document');

class Base {
  configure() {}
}

describe('remove-document behaviour', () => {
  let session;
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    session = {
      'test-category': [{ id: 'doc-1' }, { id: 'doc-2' }, { id: 'doc-3' }]
    };
    req = {
      query: {},
      baseUrl: '/registration',
      path: '/upload-evidence',
      log: jest.fn(),
      sessionModel: {
        get: jest.fn(key => session[key]),
        set: jest.fn((key, value) => {
          session[key] = value;
        })
      }
    };
    res = { redirect: jest.fn().mockReturnValue('redirected') };
    next = jest.fn();
    jest.spyOn(Base.prototype, 'configure').mockReturnValue('super-configure');

    const RemoveDocument = Behaviour('test-category')(Base);
    instance = new RemoveDocument();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('removes the requested document and redirects back to the page', () => {
    req.query.delete = 'doc-2';

    const result = instance.configure(req, res, next);

    expect(session['test-category']).toEqual([{ id: 'doc-1' }, { id: 'doc-3' }]);
    expect(req.log).toHaveBeenCalledWith('info', 'Removing document: doc-2');
    expect(res.redirect).toHaveBeenCalledWith('/registration/upload-evidence');
    expect(result).toBe('redirected');
    expect(Base.prototype.configure).not.toHaveBeenCalled();
  });

  it('leaves documents unchanged when the requested id does not exist', () => {
    req.query.delete = 'unknown';

    instance.configure(req, res, next);

    expect(session['test-category']).toHaveLength(3);
    expect(res.redirect).toHaveBeenCalled();
  });

  it('sets an empty list when the category has no documents', () => {
    delete session['test-category'];
    req.query.delete = 'doc-1';

    instance.configure(req, res, next);

    expect(req.sessionModel.set).toHaveBeenCalledWith('test-category', []);
  });

  it('defers to the parent when no document is being deleted', () => {
    const result = instance.configure(req, res, next);

    expect(result).toBe('super-configure');
    expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
    expect(req.sessionModel.set).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
