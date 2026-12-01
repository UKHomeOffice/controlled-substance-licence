'use strict';

const Behaviour = require('../../../apps/common/behaviours/custom-validation');

class ValidationError {
  constructor(key, options) {
    this.key = key;
    this.type = options.type;
  }
}

class Base {
  validateField() {}
}
Base.prototype.ValidationError = ValidationError;

describe('custom-validation behaviour', () => {
  let instance;

  const validate = (key, value) => instance.validateField(key, { form: { values: { [key]: value } } });

  beforeEach(() => {
    jest.spyOn(Base.prototype, 'validateField').mockReturnValue('super-validation');
    const CustomValidation = Behaviour(Base);
    instance = new CustomValidation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('defers to the parent for fields without custom validation', () => {
    const req = { form: { values: { 'other-field': 'anything' } } };

    expect(instance.validateField('other-field', req)).toBe('super-validation');
    expect(Base.prototype.validateField).toHaveBeenCalledWith('other-field', req);
  });

  describe('company-name', () => {
    it('accepts printable ASCII characters', () => {
      expect(validate('company-name', 'Acme & Sons (UK) Ltd.')).toBe('super-validation');
    });

    it.each(['Café Ltd', 'Acme\tLtd'])('rejects %p', value => {
      expect(validate('company-name', value)).toEqual({ key: 'company-name', type: 'companyName' });
    });
  });

  describe('company-number', () => {
    it.each(['12345678', 'SC123456', 'ni012345'])('accepts %p', value => {
      expect(validate('company-number', value)).toBe('super-validation');
    });

    it.each(['1234567', '123456789', 'ABC12345', 'SC12345A'])('rejects %p', value => {
      expect(validate('company-number', value)).toEqual({ key: 'company-number', type: 'companyNumber' });
    });

    it('defers to the parent when empty', () => {
      expect(validate('company-number', '')).toBe('super-validation');
    });
  });

  describe('ordnance-survey-reference', () => {
    it.each(['TQ1234567890', 'TQ 12345 67890', 'tq-12345-67890', 'SU12345/67890'])('accepts %p', value => {
      expect(validate('ordnance-survey-reference', value)).toBe('super-validation');
    });

    it.each(['TQ123456789', '1Q1234567890', 'TQ12345 6789X'])('rejects badly formatted %p', value => {
      expect(validate('ordnance-survey-reference', value))
        .toEqual({ key: 'ordnance-survey-reference', type: 'numFormat' });
    });

    it('rejects a correctly formatted reference that is too long', () => {
      expect(validate('ordnance-survey-reference', 'TQ 12345 678901'))
        .toEqual({ key: 'ordnance-survey-reference', type: 'lengthSize' });
    });

    it('defers to the parent when empty', () => {
      expect(validate('ordnance-survey-reference', '')).toBe('super-validation');
    });
  });

  describe('UK phone numbers', () => {
    const key = 'telephone';

    it.each(['020 7946 0000', '+44 20 7946 0000', '(020) 7946-0000'])('accepts %p', value => {
      expect(validate(key, value)).toBe('super-validation');
    });

    it.each([
      ['an invalid format', 'call 020 7946 0000'],
      ['too few digits', '12345'],
      ['an unallocated UK number', '01632 960000'],
      ['a non-UK number', '+49 89 12345678']
    ])('rejects %s', (_, value) => {
      expect(validate(key, value)).toEqual({ key, type: 'ukPhoneNumber' });
    });

    it('defers to the parent when empty', () => {
      expect(validate(key, '')).toBe('super-validation');
    });
  });

  describe('international phone numbers', () => {
    const key = 'site-owner-telephone';

    it.each(['020 7946 0000', '+49 89 12345678', '+1 212 555 0123'])('accepts %p', value => {
      expect(validate(key, value)).toBe('super-validation');
    });

    it.each([
      ['an invalid format', 'call +49 89 12345678'],
      ['too few digits', '12345'],
      ['an unallocated number', '01632 960000']
    ])('rejects %s', (_, value) => {
      expect(validate(key, value)).toEqual({ key, type: 'internationalPhoneNumber' });
    });

    it('defers to the parent when empty', () => {
      expect(validate(key, '')).toBe('super-validation');
    });
  });

  it.each([
    ['telephone', 'ukPhoneNumber'],
    ['premises-telephone', 'ukPhoneNumber'],
    ['invoicing-telephone', 'ukPhoneNumber'],
    ['who-is-completing-application-telephone', 'ukPhoneNumber'],
    ['growing-location-uk-telephone', 'ukPhoneNumber'],
    ['site-responsible-person-uk-telephone', 'ukPhoneNumber'],
    ['authorised-witness-uk-telephone', 'ukPhoneNumber'],
    ['site-owner-telephone', 'internationalPhoneNumber'],
    ['invoicing-contact-telephone', 'internationalPhoneNumber']
  ])('validates %s with the %s rule', (key, type) => {
    expect(validate(key, '12345')).toEqual({ key, type });
  });
});
