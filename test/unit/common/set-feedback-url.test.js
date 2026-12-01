'use strict';

jest.mock('../../../config.js', () => {
  const originalModule = jest.requireActual('../../../config.js');
  return {
    ...originalModule,
    feedback: {
      common: 'https://feedback.test/common',
      controlledDrugs: 'https://feedback.test/controlled-drugs',
      industrialHemp: 'https://feedback.test/industrial-hemp',
      precursorChemicals: 'https://feedback.test/precursor-chemicals',
      registration: 'https://feedback.test/registration'
    }
  };
});

const Behaviour = require('../../../apps/common/behaviours/set-feedback-url');

class Base {
  locals() {}
}

describe('set-feedback-url behaviour', () => {
  let res;
  let instance;

  beforeEach(() => {
    res = { locals: {} };
    jest.spyOn(Base.prototype, 'locals').mockReturnValue({ existing: 'local' });

    const SetFeedbackUrl = Behaviour(Base);
    instance = new SetFeedbackUrl();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['/precursor-chemicals', 'https://feedback.test/precursor-chemicals'],
    ['/controlled-drugs', 'https://feedback.test/controlled-drugs'],
    ['/industrial-hemp', 'https://feedback.test/industrial-hemp'],
    ['/registration', 'https://feedback.test/registration'],
    ['/', 'https://feedback.test/common'],
    ['/unknown-app', 'https://feedback.test/common']
  ])('sets the feedback url for %s', (baseUrl, expectedUrl) => {
    const req = { baseUrl };

    const locals = instance.locals(req, res);

    expect(res.locals.feedbackUrl).toBe(expectedUrl);
    expect(locals).toEqual({ existing: 'local' });
    expect(Base.prototype.locals).toHaveBeenCalledWith(req, res);
  });
});
