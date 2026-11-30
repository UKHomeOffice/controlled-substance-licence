'use strict';

const Behaviour = require('../../../apps/registration/behaviours/custom-redirect');

class Base {
  emit() {}
  successHandler() {}
}

describe('registration custom-redirect behaviour', () => {
  let session;
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    session = {};
    req = {
      baseUrl: '/registration',
      form: { options: { confirmStep: '/confirm' } },
      sessionModel: { get: jest.fn(key => session[key]) }
    };
    res = { redirect: jest.fn(url => `redirected:${url}`) };
    next = jest.fn();

    jest.spyOn(Base.prototype, 'emit');
    jest.spyOn(Base.prototype, 'successHandler').mockReturnValue('super-success');

    const CustomRedirect = Behaviour(Base);
    instance = new CustomRedirect();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('emits complete and redirects to the confirm step when referred by the summary', () => {
    session['referred-by-summary'] = true;

    expect(instance.successHandler(req, res, next)).toBe('redirected:/registration/confirm');
    expect(Base.prototype.emit).toHaveBeenCalledWith('complete', req, res);
    expect(Base.prototype.successHandler).not.toHaveBeenCalled();
  });

  it('emits complete and defers to the parent when not referred by the summary', () => {
    expect(instance.successHandler(req, res, next)).toBe('super-success');
    expect(Base.prototype.emit).toHaveBeenCalledWith('complete', req, res);
    expect(Base.prototype.successHandler).toHaveBeenCalledWith(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
