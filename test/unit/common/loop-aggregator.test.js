'use strict';

const Behaviour = require('../../../apps/common/behaviours/loop-aggregator');

class Base {
  constructor(options) {
    this.options = options;
  }
  getValues() {}
  locals() {}
}

describe('loop-aggregator behaviour', () => {
  const options = { aggregateTo: 'aggregated-items', aggregateFrom: ['item-name', 'item-quantity'] };
  let LoopAggregator;
  let instance;
  let session;
  let req;
  let res;
  let next;

  const item = (name, quantity) => ({
    itemTitle: name,
    fields: [
      { field: 'item-name', value: name },
      { field: 'item-quantity', value: quantity }
    ]
  });

  beforeEach(() => {
    LoopAggregator = Behaviour(Base);
    instance = new LoopAggregator(options);
    session = {};
    req = {
      params: {},
      baseUrl: '/precursor-chemicals',
      form: {
        options: {
          ...options,
          route: '/items-summary',
          addStep: 'add-item',
          titleField: 'item-name',
          fieldsConfig: {
            'item-name': { showFieldInSummary: true },
            'item-quantity': { showFieldInSummary: false, parse: value => `${value} kg` }
          }
        }
      },
      sessionModel: {
        get: jest.fn(key => session[key]),
        set: jest.fn((key, value) => {
          session[key] = value;
        }),
        unset: jest.fn(key => {
          delete session[key];
        })
      }
    };
    res = { redirect: jest.fn() };
    next = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('constructor', () => {
    it('passes options to the parent', () => {
      expect(instance.options).toBe(options);
    });

    it.each(['aggregateTo', 'aggregateFrom'])('throws if options.%s is missing', option => {
      expect(() => new LoopAggregator({ ...options, [option]: undefined }))
        .toThrow(`options.${option} is required for loops`);
    });
  });

  describe('getAggregateArray / setAggregateArray', () => {
    it('returns an empty array when nothing has been aggregated', () => {
      expect(instance.getAggregateArray(req)).toEqual([]);
    });

    it('stores and returns aggregated values under the aggregateTo field', () => {
      instance.setAggregateArray(req, [item('A', '1')]);

      expect(session['aggregated-items']).toEqual({ aggregatedValues: [item('A', '1')] });
      expect(instance.getAggregateArray(req)).toEqual([item('A', '1')]);
    });
  });

  describe('deleteItem', () => {
    it('removes the item at the given index and redirects to the loop route', () => {
      session['aggregated-items'] = { aggregatedValues: [item('A', '1'), item('B', '2'), item('C', '3')] };
      req.params.id = '1';

      instance.deleteItem(req, res);

      expect(session['aggregated-items'].aggregatedValues).toEqual([item('A', '1'), item('C', '3')]);
      expect(res.redirect).toHaveBeenCalledWith('/precursor-chemicals/items-summary');
    });

    it('only redirects when no id is given', () => {
      session['aggregated-items'] = { aggregatedValues: [item('A', '1')] };

      instance.deleteItem(req, res);

      expect(req.sessionModel.set).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith('/precursor-chemicals/items-summary');
    });
  });

  describe('updateItem', () => {
    it('moves the item values back into the session for editing and redirects to the add step', () => {
      session['aggregated-items'] = { aggregatedValues: [item('A', '1'), item('B', '2')] };
      req.params.id = '1';

      instance.updateItem(req, res);

      expect(session['aggregator-edit-id']).toBe('1');
      expect(session['item-name']).toBe('B');
      expect(session['item-quantity']).toBe('2');
      expect(session['aggregated-items'].aggregatedValues).toEqual([item('A', '1')]);
      expect(res.redirect).toHaveBeenCalledWith('/precursor-chemicals/add-item');
    });

    it('only redirects to the add step when the item does not exist', () => {
      req.params.id = '5';

      instance.updateItem(req, res);

      expect(req.sessionModel.set).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith('/precursor-chemicals/add-item');
    });
  });

  describe('addItem', () => {
    beforeEach(() => {
      session['item-name'] = 'Acetone';
      session['item-quantity'] = '5';
    });

    it('appends a new item built from the session fields and clears them', () => {
      session['aggregated-items'] = { aggregatedValues: [item('A', '1')] };
      req.form.options.aggregateFrom = ['item-name', { field: 'item-quantity', changeField: 'change-quantity' }];

      instance.addItem(req, res);

      expect(session['aggregated-items'].aggregatedValues).toEqual([
        item('A', '1'),
        {
          itemTitle: 'Acetone',
          fields: [
            {
              field: 'item-name',
              parsed: 'Acetone',
              value: 'Acetone',
              showFieldInSummary: true,
              changeField: undefined
            },
            {
              field: 'item-quantity',
              parsed: '5 kg',
              value: '5',
              showFieldInSummary: false,
              changeField: 'change-quantity'
            }
          ]
        }
      ]);
      expect(session).not.toHaveProperty('item-name');
      expect(session).not.toHaveProperty('item-quantity');
      expect(res.redirect).toHaveBeenCalledWith('/precursor-chemicals/items-summary');
    });

    it('re-inserts an edited item at its original position and clears the edit id', () => {
      session['aggregated-items'] = { aggregatedValues: [item('A', '1'), item('C', '3')] };
      session['aggregator-edit-id'] = '1';

      instance.addItem(req, res);

      expect(session['aggregated-items'].aggregatedValues.map(i => i.itemTitle)).toEqual(['A', 'Acetone', 'C']);
      expect(session).not.toHaveProperty('aggregator-edit-id');
    });

    it('uses an empty title when no title field is configured', () => {
      req.form.options.titleField = undefined;

      instance.addItem(req, res);

      expect(session['aggregated-items'].aggregatedValues[0].itemTitle).toBe('');
    });

    it('adds the item when below the aggregate limit', () => {
      req.form.options.aggregateLimit = 2;
      session['aggregated-items'] = { aggregatedValues: [item('A', '1')] };

      instance.addItem(req, res);

      expect(session['aggregated-items'].aggregatedValues).toHaveLength(2);
    });

    it('does not add the item when the aggregate limit has been reached', () => {
      req.form.options.aggregateLimit = 1;
      session['aggregated-items'] = { aggregatedValues: [item('A', '1')] };

      instance.addItem(req, res);

      expect(session['aggregated-items'].aggregatedValues).toEqual([item('A', '1')]);
      expect(res.redirect).toHaveBeenCalledWith('/precursor-chemicals/items-summary');
    });
  });

  describe('parseField', () => {
    it('uses the configured parser for the field', () => {
      expect(instance.parseField('item-quantity', '3', req)).toBe('3 kg');
      expect(instance.parseField({ field: 'item-quantity' }, '3', req)).toBe('3 kg');
    });

    it('returns the raw value when the field has no parser', () => {
      expect(instance.parseField('item-name', 'Acetone', req)).toBe('Acetone');
    });
  });

  describe('newFieldsProvided', () => {
    it('returns true when any aggregateFrom field has a value in the session', () => {
      session['item-quantity'] = '5';

      expect(instance.newFieldsProvided(req)).toBe(true);
    });

    it('returns false when no aggregateFrom fields have values', () => {
      expect(instance.newFieldsProvided(req)).toBe(false);
    });
  });

  describe('getAction', () => {
    it('returns addItem when new fields were provided', () => {
      session['item-name'] = 'Acetone';
      session['aggregated-items'] = { aggregatedValues: [item('A', '1')] };

      expect(instance.getAction(req)).toBe('addItem');
    });

    it('returns redirectToAddStep when there are no items and no new fields', () => {
      expect(instance.getAction(req)).toBe('redirectToAddStep');
    });

    it('returns undefined when there are items and no new fields', () => {
      session['aggregated-items'] = { aggregatedValues: [item('A', '1')] };

      expect(instance.getAction(req)).toBeUndefined();
    });
  });

  describe('getValues', () => {
    beforeEach(() => {
      jest.spyOn(instance, 'handleAction').mockImplementation(() => {});
    });

    it('uses the action from the route params', () => {
      req.params.action = 'delete';

      instance.getValues(req, res, next);

      expect(instance.handleAction).toHaveBeenCalledWith(req, res, next, 'delete');
    });

    it.each([
      ['no action is given', undefined],
      ['the action is edit', 'edit']
    ])('works out the action when %s', (_, action) => {
      req.params.action = action;
      session['item-name'] = 'Acetone';

      instance.getValues(req, res, next);

      expect(instance.handleAction).toHaveBeenCalledWith(req, res, next, 'addItem');
    });
  });

  describe('handleAction', () => {
    it.each([
      ['delete', 'deleteItem'],
      ['update', 'updateItem'],
      ['addItem', 'addItem'],
      ['redirectToAddStep', 'redirectToAddStep']
    ])('calls %s handler and reports a redirect', (action, method) => {
      const spy = jest.spyOn(instance, method).mockImplementation(() => {});

      expect(instance.handleAction(req, res, next, action)).toEqual({ redirected: true });
      expect(spy).toHaveBeenCalledWith(req, res);
    });

    it('falls back to the parent getValues for unknown actions', () => {
      jest.spyOn(Base.prototype, 'getValues').mockReturnValue({ some: 'value' });

      expect(instance.handleAction(req, res, next, undefined)).toEqual({ some: 'value', redirected: false });
      expect(Base.prototype.getValues).toHaveBeenCalledWith(req, res, next);
    });
  });

  describe('locals', () => {
    it('adds indexed items, the add step and the aggregate field to the parent locals', () => {
      jest.spyOn(Base.prototype, 'locals').mockReturnValue({ existing: 'local' });
      session['aggregated-items'] = { aggregatedValues: [item('A', '1'), item('B', '2')] };

      const locals = instance.locals(req, res);

      expect(Base.prototype.locals).toHaveBeenCalledWith(req, res);
      expect(locals).toEqual({
        existing: 'local',
        items: [{ ...item('A', '1'), index: 0 }, { ...item('B', '2'), index: 1 }],
        addStep: 'add-item',
        field: 'aggregated-items'
      });
    });
  });
});
