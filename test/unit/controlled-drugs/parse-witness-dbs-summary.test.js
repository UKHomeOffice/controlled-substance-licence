'use strict';

const Behaviour = require('../../../apps/controlled-drugs/behaviours/parse-witness-dbs-summary');

class Base {
  configure() {}
  locals() {}
}

describe('parse-witness-dbs-summary behaviour', () => {
  let session;
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    session = {};
    req = {
      form: { options: {} },
      sessionModel: { get: jest.fn(key => session[key]) }
    };
    res = {};
    next = jest.fn();
    jest.spyOn(Base.prototype, 'configure');

    const ParseWitnessDbsSummary = Behaviour(Base);
    instance = new ParseWitnessDbsSummary();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('configure', () => {
    it.each([
      ['an empty list', { aggregatedValues: [] }],
      ['no aggregated values', {}]
    ])('redirects adding to the loop intro when the aggregate has %s', (_, aggregate) => {
      session['aggregated-witness-dbs-info'] = aggregate;

      instance.configure(req, res, next);

      expect(req.sessionModel.get).toHaveBeenCalledWith('aggregated-witness-dbs-info');
      expect(req.form.options.addStep).toBe('witness-destruction-of-drugs');
      expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
    });

    it('does not change the add step when witnesses exist', () => {
      session['aggregated-witness-dbs-info'] = { aggregatedValues: [{ fields: [] }] };

      instance.configure(req, res, next);

      expect(req.form.options.addStep).toBeUndefined();
      expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
    });

    it('does not change the add step when the aggregate has not been created', () => {
      instance.configure(req, res, next);

      expect(req.form.options.addStep).toBeUndefined();
      expect(Base.prototype.configure).toHaveBeenCalledWith(req, res, next);
    });
  });

  describe('locals', () => {
    it('formats DBS issue dates and applies summary labels to each item', () => {
      jest.spyOn(Base.prototype, 'locals').mockReturnValue({
        other: 'local',
        items: [
          {
            fields: [
              { field: 'responsible-for-witnessing-full-name', value: 'Jane Smith', label: 'Full name' },
              { field: 'responsible-for-witnessing-dbs-fullname', value: 'Jane A Smith', label: 'Original label' },
              { field: 'responsible-for-witnessing-dbs-date-of-issue', value: '2024-03-10', label: 'Date' }
            ]
          },
          {
            fields: [
              { field: 'responsible-for-witnessing-dbs-date-of-issue', value: '2023-12-01', label: 'Date' }
            ]
          }
        ]
      });

      const locals = instance.locals(req, res);

      expect(Base.prototype.locals).toHaveBeenCalledWith(req, res);
      expect(locals.other).toBe('local');
      expect(locals.items).toEqual([
        {
          fields: [
            { field: 'responsible-for-witnessing-full-name', value: 'Jane Smith', label: 'Full name' },
            { field: 'responsible-for-witnessing-dbs-fullname', value: 'Jane A Smith', label: 'DBS application name' },
            {
              field: 'responsible-for-witnessing-dbs-date-of-issue',
              value: '2024-03-10',
              label: 'Date',
              parsed: '10 March 2024'
            }
          ]
        },
        {
          fields: [
            {
              field: 'responsible-for-witnessing-dbs-date-of-issue',
              value: '2023-12-01',
              label: 'Date',
              parsed: '1 December 2023'
            }
          ]
        }
      ]);
    });

    it('does not set a parsed value for a DBS issue date without a value', () => {
      jest.spyOn(Base.prototype, 'locals').mockReturnValue({
        items: [{ fields: [{ field: 'responsible-for-witnessing-dbs-date-of-issue', value: undefined }] }]
      });

      const locals = instance.locals(req, res);

      expect(locals.items[0].fields[0]).not.toHaveProperty('parsed');
    });

    it('handles fields without a field name', () => {
      jest.spyOn(Base.prototype, 'locals').mockReturnValue({
        items: [{ fields: [{ value: 'orphan' }] }]
      });

      expect(instance.locals(req, res).items).toEqual([{ fields: [{ value: 'orphan' }] }]);
    });

    it('returns locals unchanged when there are no items', () => {
      jest.spyOn(Base.prototype, 'locals').mockReturnValue({ items: [] });

      expect(instance.locals(req, res)).toEqual({ items: [] });
    });
  });
});
