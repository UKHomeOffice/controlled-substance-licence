'use strict';

const Behaviour = require('../../../apps/industrial-hemp/behaviours/other-business-detail');

class Base {
  locals() {}
}

describe('industrial-hemp other-business-detail behaviour', () => {
  let instance;

  beforeEach(() => {
    const OtherBusinessDetail = Behaviour(Base);
    instance = new OtherBusinessDetail();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('numbers each item title from 1 and keeps the other locals', () => {
    jest.spyOn(Base.prototype, 'locals').mockReturnValue({
      other: 'local',
      items: [
        { itemTitle: 'Acme Ltd', fields: [] },
        { itemTitle: 'Hemp Co', fields: [] }
      ]
    });
    const req = {};
    const res = {};

    const locals = instance.locals(req, res);

    expect(Base.prototype.locals).toHaveBeenCalledWith(req, res);
    expect(locals).toEqual({
      other: 'local',
      items: [
        { itemTitle: 1, fields: [] },
        { itemTitle: 2, fields: [] }
      ]
    });
  });
});
