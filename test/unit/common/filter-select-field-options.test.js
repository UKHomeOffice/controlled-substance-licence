'use strict';

const Behaviour = require('../../../apps/common/behaviours/filter-select-field-options');

class Base {
  configure() {}
}

describe('filter-select-field-options behaviour', () => {
  const options = [
    { value: 'Ephedrine', label: 'Ephedrine' },
    { value: 'Ergometrine', label: 'Ergometrine' },
    { value: 'Safrole', label: 'Safrole' },
    { value: 'other', label: 'Other' }
  ];
  let aggregate;
  let req;
  let next;
  let instance;

  const aggregateOf = values => ({
    aggregatedValues: values.map(value => ({
      fields: [{ field: 'substance', value }, { field: 'quantity', value: '1' }]
    }))
  });

  beforeEach(() => {
    aggregate = undefined;
    req = {
      sessionModel: { get: jest.fn(() => aggregate) },
      form: { options: { fields: { substance: { options: [...options] } } } }
    };
    next = jest.fn();

    const FilterSelectFieldOptions = Behaviour('aggregated-substances', 'substance')(Base);
    instance = new FilterSelectFieldOptions();
  });

  it('removes options already selected in the aggregate and calls next', () => {
    aggregate = aggregateOf(['Ephedrine', 'Safrole']);

    instance.configure(req, {}, next);

    expect(req.sessionModel.get).toHaveBeenCalledWith('aggregated-substances');
    expect(req.form.options.fields.substance.options).toEqual([
      { value: 'Ergometrine', label: 'Ergometrine' },
      { value: 'other', label: 'Other' }
    ]);
    expect(next).toHaveBeenCalledWith();
  });

  it('keeps the "other" option available even if it has been selected', () => {
    aggregate = aggregateOf(['other', 'Ergometrine']);

    instance.configure(req, {}, next);

    expect(req.form.options.fields.substance.options.map(o => o.value))
      .toEqual(['Ephedrine', 'Safrole', 'other']);
  });

  it.each([
    ['the aggregate is not set', undefined],
    ['the aggregate is empty', { aggregatedValues: [] }]
  ])('leaves all options unchanged when %s', (_, value) => {
    aggregate = value;
    const originalOptions = req.form.options.fields.substance.options;

    instance.configure(req, {}, next);

    expect(req.form.options.fields.substance.options).toBe(originalOptions);
    expect(next).toHaveBeenCalledWith();
  });
});
