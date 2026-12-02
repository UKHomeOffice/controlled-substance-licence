'use strict';

const Behaviour = require('../../../apps/controlled-drugs/behaviours/modify-witness-checkbox-field');

class Base {
  configure() {}
}

describe('modify-witness-checkbox-field behaviour', () => {
  const summaryUrl = 'https://csl.test/controlled-drugs/witness-dbs-summary';
  const otherUrl = 'https://csl.test/controlled-drugs/some-other-page';
  let session;
  let req;
  let res;
  let next;
  let instance;

  const createReq = ({ referrer, route = '/authorised-witness-information' }) => ({
    get: jest.fn(header => (header === 'Referrer' ? referrer : undefined)),
    form: { options: { route } },
    sessionModel: {
      get: jest.fn(key => session[key]),
      set: jest.fn((key, value) => {
        session[key] = value;
      })
    }
  });

  beforeEach(() => {
    session = {};
    res = {};
    next = jest.fn();
    jest.spyOn(Base.prototype, 'configure');

    const ModifyWitnessCheckboxField = Behaviour(Base);
    instance = new ModifyWitnessCheckboxField();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['missing', undefined],
    ['not a valid URL', 'not a url']
  ])('makes no session changes when the referrer is %s', (_, referrer) => {
    session = { 'responsible-for-witnessing-full-name': 'Jane Smith' };
    req = createReq({ referrer });

    instance.configure(req, res, next);

    expect(req.get).toHaveBeenCalledWith('Referrer');
    expect(req.sessionModel.set).not.toHaveBeenCalled();
    expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
  });

  it('unchecks the DBS confirmation when adding a new witness from the summary page', () => {
    session = { 'responsible-for-witnessing-confirmed-dbs': true };
    req = createReq({ referrer: summaryUrl });

    instance.configure(req, res, next);

    expect(session['responsible-for-witnessing-confirmed-dbs']).toBe(false);
    expect(req.sessionModel.set).toHaveBeenCalledTimes(1);
    expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
  });

  it('does not uncheck the DBS confirmation from the summary page on a different route', () => {
    session = { 'responsible-for-witnessing-confirmed-dbs': true };
    req = createReq({ referrer: summaryUrl, route: '/witness-dbs-information' });

    instance.configure(req, res, next);

    expect(req.sessionModel.set).not.toHaveBeenCalled();
  });

  it('does not uncheck the DBS confirmation when not coming from the summary page', () => {
    session = { 'responsible-for-witnessing-confirmed-dbs': true };
    req = createReq({ referrer: otherUrl });

    instance.configure(req, res, next);

    expect(req.sessionModel.set).not.toHaveBeenCalled();
  });

  it.each([
    ['the summary page', summaryUrl],
    ['another page', otherUrl]
  ])('checks the DBS confirmation when editing an existing witness from %s', (_, referrer) => {
    session = { 'responsible-for-witnessing-full-name': 'Jane Smith' };
    req = createReq({ referrer });

    instance.configure(req, res, next);

    expect(session['responsible-for-witnessing-confirmed-dbs']).toBe(true);
    expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
  });

  it('makes no changes when an existing witness already has the DBS confirmation checked', () => {
    session = {
      'responsible-for-witnessing-full-name': 'Jane Smith',
      'responsible-for-witnessing-confirmed-dbs': true
    };
    req = createReq({ referrer: summaryUrl });

    instance.configure(req, res, next);

    expect(req.sessionModel.set).not.toHaveBeenCalled();
  });
});
