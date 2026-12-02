
const Behaviour = require('../../../apps/common/behaviours/cancel-summary-referrer');
const reqres = require('hof').utils.reqres;

describe('cancel-summary-referrer', () => {
  test('Behaviour exports a function', () => {
    expect(typeof Behaviour).toBe('function');
  });

  class Base {
    getValues() {}
  }

  let req;
  let res;
  let CancelSummaryReferrer;
  let instance;

  beforeEach(() => {
    req = reqres.req();
    res = reqres.res();
    next = jest.fn();

    CancelSummaryReferrer = Behaviour(Base);
    instance = new CancelSummaryReferrer();
  });

  describe('The \'getValues\' method', () => {
    beforeEach(() => {
      Base.prototype.getValues = jest.fn().mockReturnValue(req, res, next);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test('getValues was called', () => {
      instance.getValues(req, res);
      expect(Base.prototype.getValues).toHaveBeenCalled();
    });

    test('Removes the \'referred-by-summary\' session item if present', () => {
      req.sessionModel.set('referred-by-summary', true);
      instance.getValues(req, res, next);
      expect(req.sessionModel.get('referred-by-summary')).toBe(undefined);
    });

    test('Does not unset anything when \'referred-by-summary\' is not set', () => {
      const unsetSpy = jest.spyOn(req.sessionModel, 'unset');
      instance.getValues(req, res, next);
      expect(unsetSpy).not.toHaveBeenCalled();
    });

    test('Passes the arguments to the parent and returns its result', () => {
      Base.prototype.getValues.mockReturnValue('super-values');
      expect(instance.getValues(req, res, next)).toBe('super-values');
      expect(Base.prototype.getValues).toHaveBeenCalledWith(req, res, next);
    });
  });
});
