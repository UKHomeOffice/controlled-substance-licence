'use strict';

const Behaviour = require('../../../apps/industrial-hemp/behaviours/custom-redirect');

class Base {
  emit() {}
  successHandler() {}
}

describe('industrial-hemp custom-redirect behaviour', () => {
  let session;
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    session = {};
    req = {
      baseUrl: '/industrial-hemp',
      form: {
        values: {},
        options: { route: '/some-step', confirmStep: '/confirm' }
      },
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

  it('emits complete and defers to the parent when no redirect applies', () => {
    expect(instance.successHandler(req, res, next)).toBe('super-success');
    expect(Base.prototype.emit).toHaveBeenCalledWith('complete', req, res);
    expect(Base.prototype.successHandler).toHaveBeenCalledWith(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('skips all custom redirects when ignoreCustomRedirect is set', () => {
    req.form.options.ignoreCustomRedirect = true;
    session['referred-by-summary'] = true;

    expect(instance.successHandler(req, res, next)).toBe('super-success');
    expect(Base.prototype.emit).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  describe('company number changed', () => {
    beforeEach(() => {
      req.form.options.route = '/company-number-changed';
    });

    it('redirects to register again when the company reference has changed', () => {
      req.form.values['is-company-ref-changed'] = 'yes';
      session['referred-by-summary'] = true;

      expect(instance.successHandler(req, res, next)).toBe('redirected:/industrial-hemp/register-again');
      expect(Base.prototype.emit).toHaveBeenCalledWith('complete', req, res);
      expect(Base.prototype.successHandler).not.toHaveBeenCalled();
    });

    it('does not redirect to register again when the company reference has not changed', () => {
      req.form.values['is-company-ref-changed'] = 'no';

      expect(instance.successHandler(req, res, next)).toBe('super-success');
    });

    it('only applies on the company number changed step', () => {
      req.form.options.route = '/another-step';
      req.form.values['is-company-ref-changed'] = 'yes';

      expect(instance.successHandler(req, res, next)).toBe('super-success');
    });
  });

  describe('referred by the information you have given us summary', () => {
    beforeEach(() => {
      session['referred-by-information-given-summary'] = true;
    });

    it('redirects back to the information summary', () => {
      expect(instance.successHandler(req, res, next))
        .toBe('redirected:/industrial-hemp/information-you-have-given-us');
      expect(Base.prototype.successHandler).not.toHaveBeenCalled();
    });

    it('takes precedence over the confirm step redirect', () => {
      session['referred-by-summary'] = true;

      instance.successHandler(req, res, next);

      expect(res.redirect).toHaveBeenCalledTimes(1);
      expect(res.redirect).toHaveBeenCalledWith('/industrial-hemp/information-you-have-given-us');
    });

    it('continues the journey when a fork condition is satisfied', () => {
      req.form.options.forks = [{ target: '/next-question', condition: () => true }];

      expect(instance.successHandler(req, res, next)).toBe('super-success');
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('continues the journey when continueOnEdit is set', () => {
      req.form.options.continueOnEdit = true;

      expect(instance.successHandler(req, res, next)).toBe('super-success');
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });

  it('redirects to the confirm step when referred by the summary', () => {
    session['referred-by-summary'] = true;

    expect(instance.successHandler(req, res, next)).toBe('redirected:/industrial-hemp/confirm');
    expect(Base.prototype.successHandler).not.toHaveBeenCalled();
  });
});
