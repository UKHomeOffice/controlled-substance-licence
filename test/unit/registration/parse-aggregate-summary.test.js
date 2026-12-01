'use strict';

const Behaviour = require('../../../apps/registration/behaviours/parse-aggregate-summary');

class Base {
  locals() {}
}

describe('registration parse-aggregate-summary behaviour', () => {
  let instance;

  const item = (businessType, otherBusinessType) => ({
    fields: [
      { field: 'business-type', value: businessType },
      ...(otherBusinessType !== undefined ? [{ field: 'other-business-type', value: otherBusinessType }] : [])
    ]
  });

  beforeEach(() => {
    const ParseAggregateSummary = Behaviour(Base);
    instance = new ParseAggregateSummary();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('parses business types to labels and flags items where "other" was selected', () => {
    jest.spyOn(Base.prototype, 'locals').mockReturnValue({
      other: 'local',
      items: [item('broker'), item('other', 'Widget testing'), item('unknown-type')]
    });
    const req = {};
    const res = {};

    const locals = instance.locals(req, res);

    expect(Base.prototype.locals).toHaveBeenCalledWith(req, res);
    expect(locals.other).toBe('local');
    expect(locals.items).toEqual([
      {
        isOtherOptionSelected: false,
        fields: [{ field: 'business-type', value: 'broker', parsed: 'Broker' }]
      },
      {
        isOtherOptionSelected: true,
        fields: [
          { field: 'business-type', value: 'other', parsed: 'Widget testing' },
          { field: 'other-business-type', value: 'Widget testing' }
        ]
      },
      {
        isOtherOptionSelected: false,
        fields: [{ field: 'business-type', value: 'unknown-type', parsed: 'unknown-type' }]
      }
    ]);
  });

  it('leaves the parsed value undefined when "other" was selected without a description', () => {
    jest.spyOn(Base.prototype, 'locals').mockReturnValue({ items: [item('other')] });

    const [parsedItem] = instance.locals({}, {}).items;

    expect(parsedItem.isOtherOptionSelected).toBe(true);
    expect(parsedItem.fields[0].parsed).toBeUndefined();
  });
});
