'use strict';

const fs = require('node:fs');
const path = require('node:path');

const mockPdfHandlers = {};
const mockPdfConverter = {
  on: jest.fn((event, handler) => {
    mockPdfHandlers[event] = handler;
  }),
  createBaseConfig: jest.fn(),
  generatePdf: jest.fn()
};
const mockUpload = { save: jest.fn(), toJSON: jest.fn(), auth: jest.fn() };

jest.mock('../../../utils/pdf-converter', () => jest.fn(() => mockPdfConverter));
jest.mock('../../../utils/file-upload', () => jest.fn(() => mockUpload));
jest.mock('../../../utils/icasework', () => ({ setReq: jest.fn(), createCase: jest.fn() }));
jest.mock('../../../utils/icasework/build-case-data', () => jest.fn());
jest.mock('../../../utils/data-service', () => ({ updateApplication: jest.fn() }));
jest.mock('../../../utils/email-service', () => ({ sendEmail: jest.fn(), prepareUpload: jest.fn() }));
jest.mock('../../../config.js', () => {
  const originalModule = jest.requireActual('../../../config.js');
  return {
    ...originalModule,
    govukNotify: {
      ...originalModule.govukNotify,
      emailTemplates: { licenceApplicationUserConfirmation: 'licence-template-id' }
    }
  };
});

const FileUpload = require('../../../utils/file-upload');
const iCasework = require('../../../utils/icasework');
const buildCaseData = require('../../../utils/icasework/build-case-data');
const { updateApplication } = require('../../../utils/data-service');
const { sendEmail, prepareUpload } = require('../../../utils/email-service');
const Behaviour = require('../../../apps/common/behaviours/submit-request');

const dbsInstructions = fs.readFileSync(
  path.join(__dirname, '../../../apps/common/views/content/en/dbs-update-service-instructions.md'),
  'utf8'
);

class Base {
  locals() {}
  successHandler() {}
}

describe('common submit-request behaviour', () => {
  const fileRows = [{
    section: 'Evidence',
    fields: [{ field: 'evidence-upload', label: 'Evidence', file: true }]
  }];
  let session;
  let translations;
  let req;
  let res;
  let next;
  let instance;

  beforeEach(() => {
    session = {
      'application-id': 42,
      'who-is-completing-application-email': 'applicant@example.com',
      'evidence-upload': [{ url: 'https://fv.test/file/evidence' }]
    };
    translations = { 'journey.email-header': 'Your application', 'journey.email-intro': 'Thanks for applying' };
    req = {
      sessionID: 'session-123',
      log: jest.fn(),
      translate: jest.fn(key => translations[key] ?? key),
      sessionModel: {
        get: jest.fn(key => session[key]),
        set: jest.fn((key, value) => {
          session[key] = value;
        })
      }
    };
    res = {};
    next = jest.fn();

    jest.spyOn(Base.prototype, 'locals').mockReturnValue({ rows: fileRows });
    jest.spyOn(Base.prototype, 'successHandler').mockReturnValue('success');

    mockPdfConverter.createBaseConfig.mockReturnValue({ licenceLabel: 'Controlled drugs' });
    mockPdfConverter.generatePdf.mockReset()
      .mockResolvedValueOnce('business-pdf')
      .mockResolvedValueOnce('applicant-pdf');
    mockUpload.save.mockResolvedValue();
    mockUpload.toJSON.mockReturnValue({ url: 'https://fv.test/file/generate-link/business' });
    mockUpload.auth.mockResolvedValue({ bearer: 'fv-token' });
    buildCaseData.mockReturnValue({ Type: 'ControlledDrugs' });
    iCasework.createCase.mockResolvedValue({ caseid: 'REF-001' });
    updateApplication.mockResolvedValue(42);
    prepareUpload.mockReturnValue('applicant-pdf-link');
    sendEmail.mockResolvedValue();

    const SubmitRequest = Behaviour(Base);
    instance = new SubmitRequest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('generates PDFs, creates the case, updates the application and emails the applicant', async () => {
    const result = await instance.successHandler(req, res, next);
    const expectedFiles = [{
      field: 'evidence-upload',
      urls: [{ url: 'https://fv.test/file/evidence' }],
      label: 'Evidence'
    }];

    expect(result).toBe('success');
    expect(next).not.toHaveBeenCalled();
    expect(mockPdfConverter.createBaseConfig).toHaveBeenCalledWith(req, res);
    expect(mockPdfConverter.generatePdf).toHaveBeenNthCalledWith(
      1, req, res, { rows: fileRows }, { licenceLabel: 'Controlled drugs' }, expectedFiles
    );
    expect(mockPdfConverter.generatePdf).toHaveBeenNthCalledWith(
      2, req, res, { rows: fileRows }, { licenceLabel: 'Controlled drugs' }, null
    );
    expect(FileUpload).toHaveBeenCalledWith({
      name: 'session-123.pdf',
      data: 'business-pdf',
      mimetype: 'application/pdf',
      url: 'https://fv.test/file/generate-link/business'
    });
    expect(buildCaseData).toHaveBeenCalledWith(
      req,
      expect.objectContaining({ url: 'https://fv.test/file/generate-link/business' }),
      expectedFiles,
      'fv-token'
    );
    expect(iCasework.setReq).toHaveBeenCalledWith(req);
    expect(iCasework.createCase).toHaveBeenCalledWith({ Type: 'ControlledDrugs' });
    expect(session.referenceNumber).toBe('REF-001');
    expect(updateApplication).toHaveBeenCalledWith({ applicationId: 42, caseId: 'REF-001', statusId: 3 });
    expect(prepareUpload).toHaveBeenCalledWith('applicant-pdf');
    expect(sendEmail).toHaveBeenCalledWith('licence-template-id', 'applicant@example.com', {
      referenceNumber: 'REF-001',
      emailHeader: 'Your application',
      emailIntro: 'Thanks for applying',
      licenseType: 'Controlled drugs',
      applicantSubmissionLink: 'applicant-pdf-link',
      dbsUpdateServiceInstructions: ''
    });
    expect(Base.prototype.successHandler).toHaveBeenCalledWith(req, res, next);
  });

  it('uses the email header as the intro when there is no intro translation', async () => {
    delete translations['journey.email-intro'];

    await instance.successHandler(req, res, next);

    expect(sendEmail.mock.calls[0][2].emailIntro).toBe('Your application');
  });

  it('includes DBS update service instructions when a witness has a DBS subscription', async () => {
    session['aggregated-witness-dbs-info'] = {
      aggregatedValues: [
        { fields: [{ field: 'responsible-for-witnessing-dbs-subscription', value: 'no' }] },
        { fields: [{ field: 'responsible-for-witnessing-dbs-subscription', value: 'yes' }] }
      ]
    };

    await instance.successHandler(req, res, next);

    expect(sendEmail.mock.calls[0][2].dbsUpdateServiceInstructions).toBe(dbsInstructions);
  });

  it('does not include DBS update service instructions when no witness has a DBS subscription', async () => {
    session['aggregated-witness-dbs-info'] = {
      aggregatedValues: [{ fields: [{ field: 'responsible-for-witnessing-dbs-subscription', value: 'no' }] }, {}]
    };

    await instance.successHandler(req, res, next);

    expect(sendEmail.mock.calls[0][2].dbsUpdateServiceInstructions).toBe('');
  });

  it('logs PDF converter success and failure events', async () => {
    await instance.successHandler(req, res, next);

    mockPdfHandlers.success();
    expect(req.log).toHaveBeenCalledWith('info', 'PDF generation succeeded');

    mockPdfHandlers.fail(new Error('timeout'), { body: 'x' }, { url: '/convert' }, 504, 3000);
    const errorLog = req.log.mock.calls.find(([level]) => level === 'error')[1];
    expect(errorLog).toContain('PDF generation failed: message: timeout');
    expect(errorLog).toContain('responseData: {"body":"x"}');
    expect(errorLog).toContain('originalSettings: {"url":"/convert"}');
    expect(errorLog).toContain('statusCode: 504');
    expect(errorLog).toContain('responseTime: 3000');
  });

  describe('failures', () => {
    const expectStoppedWith = message => {
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ message }));
      expect(req.log).toHaveBeenCalledWith('error', message);
      expect(Base.prototype.successHandler).not.toHaveBeenCalled();
    };

    it('stops if PDF generation fails', async () => {
      mockPdfConverter.generatePdf.mockReset().mockRejectedValue(new Error('pdf down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to generate PDF data: Error: pdf down');
      expect(FileUpload).not.toHaveBeenCalled();
    });

    it('stops if the business PDF upload fails', async () => {
      mockUpload.save.mockRejectedValue(new Error('vault down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to upload business PDF: Error: vault down');
      expect(mockUpload.auth).not.toHaveBeenCalled();
    });

    it('stops if fetching the file-vault auth token fails', async () => {
      mockUpload.auth.mockRejectedValue(new Error('keycloak down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to fetch authToken: Error: keycloak down');
      expect(buildCaseData).not.toHaveBeenCalled();
    });

    it('stops if creating the iCasework case fails', async () => {
      iCasework.createCase.mockRejectedValue(new Error('icasework down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to get Reference number from iCasework: icasework down');
      expect(updateApplication).not.toHaveBeenCalled();
    });

    it('stops and passes the original error on if updating the application fails', async () => {
      const error = new Error('db down');
      updateApplication.mockRejectedValue(error);

      await instance.successHandler(req, res, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(req.log).toHaveBeenCalledWith('error', 'Failed to updated application: db down');
      expect(sendEmail).not.toHaveBeenCalled();
      expect(Base.prototype.successHandler).not.toHaveBeenCalled();
    });

    it('stops if sending the confirmation email fails', async () => {
      sendEmail.mockRejectedValue(new Error('notify down'));

      await instance.successHandler(req, res, next);

      expectStoppedWith('Failed to send Application confirmation email: Error: notify down');
    });
  });
});
