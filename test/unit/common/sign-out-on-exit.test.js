'use strict';

jest.mock('../../../utils/auth', () => ({
  setReq: jest.fn(),
  logout: jest.fn()
}));

jest.mock('../../../utils', () => ({
  ...jest.requireActual('../../../utils'),
  resetAllSessions: jest.fn()
}));

const auth = require('../../../utils/auth');
const { resetAllSessions } = require('../../../utils');
const Behaviour = require('../../../apps/common/behaviours/sign-out-on-exit');

class Base {
  render() {}
}

describe('sign-out-on-exit behaviour', () => {
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    req = { log: jest.fn() };
    res = {};
    next = jest.fn();
    jest.spyOn(Base.prototype, 'render').mockReturnValue('rendered');

    const SignOutOnExit = Behaviour(Base);
    instance = new SignOutOnExit();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('logs out of Keycloak, resets all sessions and renders the page', () => {
    const result = instance.render(req, res, next);

    expect(auth.setReq).toHaveBeenCalledWith(req);
    expect(auth.logout).toHaveBeenCalled();
    expect(auth.setReq.mock.invocationCallOrder[0]).toBeLessThan(auth.logout.mock.invocationCallOrder[0]);
    expect(req.log).toHaveBeenCalledWith('info', 'Clear session on sign out');
    expect(resetAllSessions).toHaveBeenCalledWith(req);
    expect(Base.prototype.render).toHaveBeenCalledWith(req, res, next);
    expect(result).toBe('rendered');
  });

  it('resets sessions before rendering the page', () => {
    instance.render(req, res, next);

    expect(resetAllSessions.mock.invocationCallOrder[0])
      .toBeLessThan(Base.prototype.render.mock.invocationCallOrder[0]);
  });
});
