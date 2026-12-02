'use strict';

const buildCaseData = require('../../../utils/icasework/build-case-data');

const AUTH_TOKEN = 'auth-token';
const NOW = new Date('2025-06-01T10:00:00Z');

const createReq = (sessionData = {}) => ({
  sessionModel: { get: jest.fn(key => sessionData[key]) },
  translate: jest.fn(key => `translated:${key}`)
});

const aggregate = items => ({
  aggregatedValues: items.map(fields => ({
    fields: Object.entries(fields).map(([field, value]) => ({ field, value }))
  }))
});

const licenceHolderAddress = {
  'licence-holder-address-line-1': '1 Holder Street',
  'licence-holder-address-line-2': '',
  'licence-holder-town-or-city': 'Holdertown',
  'licence-holder-postcode': 'HH1 1HH'
};

const premisesAddress = {
  'premises-address-line-1': '2 Premises Road',
  'premises-address-line-2': 'Unit 3',
  'premises-town-or-city': 'Premtown',
  'premises-postcode': 'PP2 2PP'
};

describe('buildCaseData', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('throws when authToken is not provided', () => {
    expect(() => buildCaseData(createReq(), null, [])).toThrow(
      'authToken is required to build case data for iCasework with downloadable documents'
    );
  });

  it('includes the common base fields', () => {
    const result = buildCaseData(createReq(), null, [], AUTH_TOKEN);

    expect(result).toMatchObject({
      Format: 'json',
      RequestDate: NOW.toISOString(),
      RequestMethod: 'HOF'
    });
  });

  describe('documents', () => {
    it('adds the application form and uploaded files with vault URLs', () => {
      const req = createReq();
      const applicationForm = { url: 'https://fv.test/file/form-1', mimetype: 'application/pdf' };
      const applicationFiles = [
        { label: 'Category A', urls: [{ url: 'https://fv.test/file/a', name: 'a.pdf', mimetype: 'application/pdf' }] },
        { label: 'Category B', urls: [{ url: 'https://fv.test/file/b', name: 'b.png', mimetype: 'image/png' }] }
      ];

      const result = buildCaseData(req, applicationForm, applicationFiles, AUTH_TOKEN);

      expect(req.translate).toHaveBeenCalledWith('journey.formName');
      expect(result).toMatchObject({
        'Document1.URL': 'https://fv.test/vault/form-1?token=auth-token',
        'Document1.Name': 'translated:journey.formName',
        'Document1.MimeType': 'application/pdf',
        'Document1.URLLoadContent': true,
        'Document1.InSummary': true,
        'Document2.URL': 'https://fv.test/vault/a?token=auth-token',
        'Document2.Name': 'a.pdf',
        'Document2.MimeType': 'application/pdf',
        'Document2.Category': 'Category A',
        'Document2.URLLoadContent': true,
        'Document2.InSummary': true,
        'Document3.URL': 'https://fv.test/vault/b?token=auth-token',
        'Document3.Name': 'b.png',
        'Document3.MimeType': 'image/png',
        'Document3.Category': 'Category B'
      });
      expect(result).not.toHaveProperty(['Document1.Category']);
      expect(result).not.toHaveProperty(['Document4.URL']);
    });

    it('numbers uploaded files from Document1 when there is no application form', () => {
      const applicationFiles = [
        { label: 'Category A', urls: [{ url: 'https://fv.test/file/a', name: 'a.pdf', mimetype: 'application/pdf' }] }
      ];

      const result = buildCaseData(createReq(), null, applicationFiles, AUTH_TOKEN);

      expect(result['Document1.URL']).toBe('https://fv.test/vault/a?token=auth-token');
      expect(result['Document1.Category']).toBe('Category A');
    });

    it('numbers every file sequentially, including multiple files in one category', () => {
      const file = name => ({ url: `https://fv.test/file/${name}`, name, mimetype: 'application/pdf' });
      const applicationForm = { url: 'https://fv.test/file/form-1', mimetype: 'application/pdf' };
      const applicationFiles = [
        { label: 'Category A', urls: [file('a1.pdf'), file('a2.pdf'), file('a3.pdf')] },
        { label: 'Empty', urls: [] },
        { label: 'Category B', urls: [file('b1.pdf')] }
      ];

      const result = buildCaseData(createReq(), applicationForm, applicationFiles, AUTH_TOKEN);

      const documents = Object.keys(result)
        .filter(key => key.endsWith('.Name'))
        .map(key => [key, result[key], result[key.replace('.Name', '.Category')]]);
      expect(documents).toEqual([
        ['Document1.Name', 'translated:journey.formName', undefined],
        ['Document2.Name', 'a1.pdf', 'Category A'],
        ['Document3.Name', 'a2.pdf', 'Category A'],
        ['Document4.Name', 'a3.pdf', 'Category A'],
        ['Document5.Name', 'b1.pdf', 'Category B']
      ]);
      expect(result['Document3.URL']).toBe('https://fv.test/vault/a2.pdf?token=auth-token');
    });

    it('ignores categories without urls', () => {
      const result = buildCaseData(createReq(), null, [{ label: 'Empty' }], AUTH_TOKEN);

      expect(Object.keys(result).some(key => key.startsWith('Document'))).toBe(false);
    });

    it('throws when a document has no url', () => {
      expect(() => buildCaseData(createReq(), { mimetype: 'application/pdf' }, [], AUTH_TOKEN)).toThrow(
        'Both url and token are required to build a vault URL'
      );
    });
  });

  describe('registration (default)', () => {
    it('builds registration case data with translated and parsed business types', () => {
      const req = createReq({
        ...licenceHolderAddress,
        'licence-type': undefined,
        'applicant-id': 'app-1',
        'applicant-username': 'user-1',
        'company-name': 'Acme Ltd',
        'company-number': '12345678',
        telephone: '01234 567890',
        email: 'acme@example.com',
        'registered-charity': 'no',
        'aggregated-business-type': aggregate([
          { 'business-type': 'broker' },
          { 'business-type': 'other', 'other-business-type': 'Widget testing' },
          { 'business-type': 'unknown-type' }
        ])
      });

      const result = buildCaseData(req, null, [], AUTH_TOKEN);

      expect(result).toEqual({
        Format: 'json',
        RequestDate: NOW.toISOString(),
        RequestMethod: 'HOF',
        Type: '47400',
        OrganisationUserId: 'app-1',
        OrganisationRef: 'app-1',
        OrganisationUserName: 'user-1',
        ExternalId: 'user-1',
        OrganisationName: 'Acme Ltd',
        OrganisationAddress: '1 Holder Street\nHoldertown',
        OrganisationRegion: '',
        OrganisationPostcode: 'HH1 1HH',
        OrganisationBusinessNumber: '12345678',
        OrganisationPhone: '01234 567890',
        OrganisationEmail: 'acme@example.com',
        OrganisationRegisteredCharity: 'translated:fields.registered-charity.options.no.label',
        OrganisationBusinessType: 'Broker\nOther: Widget testing\nunknown-type'
      });
    });

    it('sets OrganisationBusinessType to null when no business types are present', () => {
      const result = buildCaseData(createReq(), null, [], AUTH_TOKEN);

      expect(result.Type).toBe('47400');
      expect(result.OrganisationBusinessType).toBeNull();
    });
  });

  describe('amendment', () => {
    it('builds amendment case data when amending an existing application', () => {
      const req = createReq({
        'application-form-type': 'amend-application',
        'amend-application-details': 'CASE-999',
        'licence-type': 'controlled-drugs'
      });

      const result = buildCaseData(req, null, [], AUTH_TOKEN);

      expect(result).toEqual({
        Format: 'json',
        RequestDate: NOW.toISOString(),
        RequestMethod: 'HOF',
        Type: '47980',
        CaseId: 'CASE-999'
      });
    });

    it('uses the licence type for new applications even if amend details are set', () => {
      const req = createReq({
        'application-form-type': 'new-application',
        'amend-application-details': 'CASE-999',
        'licence-type': 'industrial-hemp'
      });

      expect(buildCaseData(req, null, [], AUTH_TOKEN).Type).toBe('Hemp');
    });

    it('uses the licence type when there are no amend details', () => {
      const req = createReq({
        'application-form-type': 'amend-application',
        'licence-type': 'precursor-chemicals'
      });

      expect(buildCaseData(req, null, [], AUTH_TOKEN).Type).toBe('PrecursorChemicals');
    });
  });

  describe('industrial-hemp', () => {
    it('builds industrial hemp case data', () => {
      const req = createReq({
        ...licenceHolderAddress,
        'licence-type': 'industrial-hemp',
        'applicant-id': 'app-1',
        'licensee-type': 'existing-licensee-renew-or-change-site',
        'company-name': 'Hemp Co',
        email: 'hemp@example.com',
        'growing-location-address-line-1': 'Field Farm',
        'growing-location-address-line-2': '',
        'growing-location-town-or-city': 'Fieldtown',
        'growing-location-postcode': 'FF1 1FF',
        'growing-location-uk-telephone': '01111 111111',
        'growing-location-email': 'farm@example.com',
        'site-responsible-person-full-name': 'Resp Person',
        'site-responsible-person-email': 'resp@example.com',
        'responsible-person-dbs-date-of-issue': '2024-01-15T12:00:00',
        'authorised-witness-full-name': 'Wit Ness',
        'authorised-witness-email': 'witness@example.com',
        'authorised-witness-dbs-date-of-issue': '2024-02-20T12:00:00',
        'hold-other-regulatory-licences': 'yes',
        'how-many-fields': '3',
        'cultivation-field-details': 'Field details',
        'who-own-fields': 'Owner details',
        'different-postcode-details': 'Postcode details',
        'seed-supplier-details': 'Seed details',
        'customer-base-details': 'Customer details',
        'end-product-details': 'End product details',
        'invoicing-purchase-order-number': 'PO-1'
      });

      const result = buildCaseData(req, null, [], AUTH_TOKEN);

      expect(result).toMatchObject({
        Type: 'Hemp',
        'Applicant.Id': 'app-1',
        Renewal: 'translated:fields.licensee-type.options.existing-licensee-renew-or-change-site.label',
        'Applicant.OrganisationName': 'Hemp Co',
        'Applicant.OrganisationAlternativeId1': 'app-1',
        'Applicant.OrganisationAddress': '1 Holder Street\nHoldertown',
        'Applicant.OrganisationPostcode': 'HH1 1HH',
        'Applicant.OrganisationEmail': 'hemp@example.com',
        SiteAddress: 'Field Farm\nFieldtown',
        SiteAddressPostcode: 'FF1 1FF',
        SitePhone: '01111 111111',
        SiteEmailContactAddress: 'farm@example.com',
        RespName: 'Resp Person',
        EmailAddressRp: 'resp@example.com',
        DbsCheck: 'Yes',
        DbsDisclosure: '15/01/2024',
        WitnessName: 'Wit Ness',
        WitnessEmail: 'witness@example.com',
        WitnessDbsCheck: 'Yes',
        WitnessDisclosure: '20/02/2024',
        HoLicencesAlreadyHeld: 'translated:fields.hold-other-regulatory-licences.options.yes.label',
        NumberHempFields: '3',
        HempFieldsDetails: 'Field details',
        OwnFields: 'Owner details',
        FieldsDifferentPostcode: 'Postcode details',
        RecordsSeedSuppliers: 'Seed details',
        RecordsCustomerBaseProduct: 'Customer details',
        RecordsEndProduct: 'End product details',
        InvoicingPoNum: 'PO-1'
      });
    });
  });

  describe('controlled-drugs', () => {
    const baseSession = {
      ...licenceHolderAddress,
      ...premisesAddress,
      'licence-type': 'controlled-drugs',
      'applicant-id': 'app-1',
      'licensee-type': 'first-time-licensee',
      'company-name': 'Drugs Co',
      email: 'drugs@example.com',
      'premises-telephone': '02222 222222',
      'premises-email': 'premises@example.com',
      'person-in-charge-full-name': 'Main Person',
      'person-in-charge-email-address': 'main@example.com',
      'person-in-charge-dbs-date-of-issue': '2024-03-10T12:00:00',
      'has-anyone-received-criminal-conviction': 'no',
      tradingReasons: 'Broker, Importer',
      'invoicing-purchase-order-number': 'PO-2'
    };

    it('uses the licence holder address and person in charge by default', () => {
      const result = buildCaseData(createReq(baseSession), null, [], AUTH_TOKEN);

      expect(result).toMatchObject({
        Type: 'ControlledDrugs',
        'Applicant.Id': 'app-1',
        Renewal: 'translated:fields.licensee-type.options.first-time-licensee.label',
        'Applicant.OrganisationName': 'Drugs Co',
        'Applicant.OrganisationAddress': '1 Holder Street\nHoldertown',
        SiteAddress: '1 Holder Street\nHoldertown',
        SiteAddressPostcode: 'HH1 1HH',
        SitePhone: '02222 222222',
        SiteEmailContactAddress: 'premises@example.com',
        ManagingDirectorName: 'Main Person',
        EmailMd: 'main@example.com',
        MdDbsDisclosure: '10/03/2024',
        CriminalConvictions: 'no',
        SecurityName: 'Main Person',
        SecurityEmailAddress: 'main@example.com',
        SecDbsDisclosure: '10/03/2024',
        RespName: 'Main Person',
        EmailAddressRp: 'main@example.com',
        DbsDisclosure: '10/03/2024',
        SiteBusinessType: 'Broker, Importer',
        OtherBusinessType: '',
        InvoicingPoNum: 'PO-2'
      });
      expect(Object.keys(result).some(key => key.startsWith('Witness'))).toBe(false);
    });

    it('uses the premises address and other responsible people when specified', () => {
      const req = createReq({
        ...baseSession,
        'is-premises-address-same': 'no',
        'responsible-for-security': 'someone-else',
        'person-responsible-for-security-full-name': 'Security Person',
        'person-responsible-for-security-email-address': 'security@example.com',
        'person-responsible-for-security-dbs-date-of-issue': '2024-04-11T12:00:00',
        'responsible-for-compliance-regulatory': 'someone-else',
        'responsible-for-compliance-regulatory-full-name': 'Compliance Person',
        'responsible-for-compliance-regulatory-email-address': 'compliance@example.com',
        'responsible-for-compliance-regulatory-dbs-date-of-issue': '2024-05-12T12:00:00',
        tradingCustomReasons: 'Custom reason'
      });

      const result = buildCaseData(req, null, [], AUTH_TOKEN);

      expect(result).toMatchObject({
        SiteAddress: '2 Premises Road\nUnit 3\nPremtown',
        SiteAddressPostcode: 'PP2 2PP',
        SecurityName: 'Security Person',
        SecurityEmailAddress: 'security@example.com',
        SecDbsDisclosure: '11/04/2024',
        RespName: 'Compliance Person',
        EmailAddressRp: 'compliance@example.com',
        DbsDisclosure: '12/05/2024',
        OtherBusinessType: 'Custom reason'
      });
    });

    it('adds a numbered entry for each additional witness', () => {
      const req = createReq({
        ...baseSession,
        'aggregated-witness-dbs-info': aggregate([
          {
            'responsible-for-witnessing-full-name': 'Witness One',
            'responsible-for-witnessing-email-address': 'one@example.com',
            'responsible-for-witnessing-dbs-date-of-issue': '2024-06-01T12:00:00'
          },
          {
            'responsible-for-witnessing-full-name': 'Witness Two'
          }
        ])
      });

      const result = buildCaseData(req, null, [], AUTH_TOKEN);

      expect(result).toMatchObject({
        'Witness1.WitnessName': 'Witness One',
        'Witness1.WitnessAddress': '',
        'Witness1.WitnessAddressPostcode': '',
        'Witness1.WitnessEmailAddress': 'one@example.com',
        'Witness1.WitnessDbsCheck': 'Yes',
        'Witness1.WitnessDisclosure': '01/06/2024',
        'Witness2.WitnessName': 'Witness Two',
        'Witness2.WitnessEmailAddress': '',
        'Witness2.WitnessDbsCheck': 'Yes',
        'Witness2.WitnessDisclosure': ''
      });
      expect(result).not.toHaveProperty(['Witness3.WitnessName']);
    });
  });

  describe('precursor-chemicals', () => {
    const baseSession = {
      ...licenceHolderAddress,
      ...premisesAddress,
      'licence-type': 'precursor-chemicals',
      'applicant-id': 'app-1',
      'licensee-type': 'first-time-licensee',
      'company-name': 'Chem Co',
      email: 'chem@example.com',
      'premises-telephone': '03333 333333',
      'premises-email': 'premises@example.com',
      'responsible-officer-fullname': 'Officer Person',
      'responsible-officer-email': 'officer@example.com',
      'responsible-officer-dbs-date-of-issue': '2024-07-02T12:00:00',
      'guarantor-full-name': 'Guarantor Person',
      'guarantor-email-address': 'guarantor@example.com',
      'guarantor-dbs-date-of-issue': '2024-08-03T12:00:00',
      'has-anyone-received-criminal-conviction': 'yes',
      'invoicing-purchase-order-number': 'PO-3'
    };

    it('builds precursor chemicals case data using the licence holder address by default', () => {
      const result = buildCaseData(createReq(baseSession), null, [], AUTH_TOKEN);

      expect(result).toMatchObject({
        Type: 'PrecursorChemicals',
        'Applicant.Id': 'app-1',
        Renewal: 'translated:fields.licensee-type.options.first-time-licensee.label',
        'Applicant.OrganisationName': 'Chem Co',
        'Applicant.OrganisationRef': 'app-1',
        'Applicant.OrganisationAddress': '1 Holder Street\nHoldertown',
        'Applicant.OrganisationPostcode': 'HH1 1HH',
        'Applicant.OrganisationEmail': 'chem@example.com',
        SiteAddress: '1 Holder Street\nHoldertown',
        SiteAddressPostcode: 'HH1 1HH',
        SitePhone: '03333 333333',
        SiteEmailContactAddress: 'premises@example.com',
        RespName: 'Officer Person',
        EmailAddressRp: 'officer@example.com',
        DbsCheck: 'Yes',
        DbsDisclosure: '02/07/2024',
        GuarName: 'Guarantor Person',
        GuarEmailAddress: 'guarantor@example.com',
        GuarDbsCheck: 'Yes',
        GuarDbsDisclosure: '03/08/2024',
        CriminalConvictions: 'translated:fields.has-anyone-received-criminal-conviction.options.yes.label',
        InvoicingPoNum: 'PO-3'
      });
    });

    it('uses the premises address when it differs from the licence holder address', () => {
      const req = createReq({ ...baseSession, 'is-premises-address-same': 'no' });

      const result = buildCaseData(req, null, [], AUTH_TOKEN);

      expect(result.SiteAddress).toBe('2 Premises Road\nUnit 3\nPremtown');
      expect(result.SiteAddressPostcode).toBe('PP2 2PP');
    });
  });
});
