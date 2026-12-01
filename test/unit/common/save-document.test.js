'use strict';

const mockUploadSave = jest.fn();
const mockUploadToJSON = jest.fn();

jest.mock('../../../utils/file-upload', () => jest.fn().mockImplementation(document => ({
  document,
  save: mockUploadSave,
  toJSON: mockUploadToJSON
})));

jest.mock('../../../config.js', () => {
  const originalModule = jest.requireActual('../../../config.js');
  return {
    ...originalModule,
    upload: {
      ...originalModule.upload,
      maxFileSizeInBytes: 100,
      allowedMimeTypes: ['application/pdf', 'image/png'],
      documentCategories: {
        'test-category': { limit: 2, limitValidationError: 'testCategoryLimit' },
        'pdf-only-category': {
          limit: 5,
          limitValidationError: 'pdfOnlyLimit',
          allowedMimeTypes: ['application/pdf']
        }
      }
    }
  };
});

const FileUpload = require('../../../utils/file-upload');
const Behaviour = require('../../../apps/common/behaviours/save-document');

class ValidationError {
  constructor(key, options) {
    this.key = key;
    this.type = options.type;
    this.arguments = options.arguments;
  }
}

class Base {
  process() {}
  locals() {}
  validateField() {}
  saveValues() {}
}
Base.prototype.ValidationError = ValidationError;

describe('save-document behaviour', () => {
  const fieldName = 'document-upload';
  let session;
  let req;
  let res;
  let next;
  let instance;

  const createFile = overrides => ({
    name: 'evidence.pdf',
    data: Buffer.from('file'),
    mimetype: 'application/pdf',
    size: 50,
    truncated: false,
    ...overrides
  });

  const useCategory = category => {
    const SaveDocument = Behaviour(category, fieldName)(Base);
    instance = new SaveDocument();
  };

  beforeEach(() => {
    session = {};
    req = {
      files: {},
      form: { values: {} },
      body: {},
      baseUrl: '/registration',
      path: '/upload-evidence',
      log: jest.fn(),
      sessionModel: {
        get: jest.fn(key => session[key]),
        set: jest.fn((key, value) => {
          session[key] = value;
        })
      }
    };
    res = { redirect: jest.fn() };
    next = jest.fn();

    jest.spyOn(Base.prototype, 'process').mockImplementation(() => {});
    jest.spyOn(Base.prototype, 'locals').mockReturnValue({ existing: 'local' });
    jest.spyOn(Base.prototype, 'validateField').mockReturnValue('super-validation');
    jest.spyOn(Base.prototype, 'saveValues').mockReturnValue('super-save');

    useCategory('test-category');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  describe('process', () => {
    it('sets the uploaded file name as the field value and logs a sanitised name', () => {
      req.files[fieldName] = createFile({ name: 'certificate.pdf' });

      instance.process(req, res, next);

      expect(req.form.values[fieldName]).toBe('certificate.pdf');
      expect(req.log).toHaveBeenCalledWith(
        'info', `Processing field ${fieldName} with value: ce**REDACTED**te.pdf`
      );
      expect(Base.prototype.process).toHaveBeenCalledWith(req, res, next);
    });

    it.each([
      ['no files', undefined],
      ['no file for the field', { 'other-field': {} }]
    ])('leaves the form values unchanged when there are %s', (_, files) => {
      req.files = files;

      instance.process(req, res, next);

      expect(req.form.values).toEqual({});
      expect(req.log).not.toHaveBeenCalled();
      expect(Base.prototype.process).toHaveBeenCalledWith(req, res, next);
    });
  });

  describe('locals', () => {
    it('adds the documents for the category to the locals', () => {
      session['test-category'] = [{ id: '1', name: 'evidence.pdf' }];

      expect(instance.locals(req, res)).toEqual({
        existing: 'local',
        documents: [{ id: '1', name: 'evidence.pdf' }]
      });
      expect(Base.prototype.locals).toHaveBeenCalledWith(req, res);
    });

    it('defaults documents to an empty array', () => {
      expect(instance.locals(req, res).documents).toEqual([]);
    });
  });

  describe('validateField', () => {
    it.each(['continueWithoutUpload', 'save-and-exit'])(
      'returns a required error when submitting with %s and no documents uploaded', button => {
        req.body[button] = 'true';

        const error = instance.validateField(fieldName, req);

        expect(error).toBeInstanceOf(ValidationError);
        expect(error).toEqual(expect.objectContaining({ key: fieldName, type: 'required' }));
        expect(Base.prototype.validateField).not.toHaveBeenCalled();
      }
    );

    it('defers to the parent when continuing without upload and documents exist', () => {
      req.body.continueWithoutUpload = 'true';
      session['test-category'] = [{ name: 'existing.pdf' }];

      expect(instance.validateField(fieldName, req)).toBe('super-validation');
      expect(Base.prototype.validateField).toHaveBeenCalledWith(fieldName, req);
    });

    it('defers to the parent when there is no file to validate', () => {
      expect(instance.validateField(fieldName, req)).toBe('super-validation');
    });

    it('defers to the parent for a valid file', () => {
      req.files[fieldName] = createFile();

      expect(instance.validateField(fieldName, req)).toBe('super-validation');
    });

    it.each([
      ['larger than the maximum size', { size: 101 }],
      ['truncated by the server', { truncated: true }]
    ])('returns a maxFileSize error when the file is %s', (_, overrides) => {
      req.files[fieldName] = createFile(overrides);

      expect(instance.validateField(fieldName, req).type).toBe('maxFileSize');
    });

    it('returns a fileType error when the mimetype is not allowed globally', () => {
      req.files[fieldName] = createFile({ mimetype: 'text/plain' });

      expect(instance.validateField(fieldName, req).type).toBe('fileType');
    });

    it('uses category specific allowed mimetypes when configured', () => {
      useCategory('pdf-only-category');
      req.files[fieldName] = createFile({ name: 'photo.png', mimetype: 'image/png' });

      expect(instance.validateField(fieldName, req).type).toBe('fileType');
    });

    it('returns the category limit error when the upload limit has been reached', () => {
      session['test-category'] = [{ name: 'one.pdf' }, { name: 'two.pdf' }];
      req.files[fieldName] = createFile();

      expect(instance.validateField(fieldName, req)).toEqual(expect.objectContaining({
        type: 'testCategoryLimit',
        arguments: [[2]]
      }));
    });

    it('returns a duplicate file error when a file with the same name was already uploaded', () => {
      session['test-category'] = [{ name: 'evidence.pdf' }];
      req.files[fieldName] = createFile();

      expect(instance.validateField(fieldName, req)).toEqual(expect.objectContaining({
        type: 'isDuplicateFileName',
        arguments: [['evidence.pdf']]
      }));
    });
  });

  describe('saveValues', () => {
    it('uploads the file, stores it in the category and redirects back to the page', async () => {
      session['test-category'] = [{ id: 'existing' }];
      req.files[fieldName] = createFile({ name: 'certificate.pdf' });
      mockUploadSave.mockResolvedValueOnce();
      mockUploadToJSON.mockReturnValueOnce({ id: 'new', name: 'certificate.pdf' });

      await instance.saveValues(req, res, next);

      expect(FileUpload).toHaveBeenCalledWith({
        name: 'certificate.pdf',
        data: req.files[fieldName].data,
        mimetype: 'application/pdf'
      });
      expect(mockUploadSave).toHaveBeenCalled();
      expect(session['test-category']).toEqual([{ id: 'existing' }, { id: 'new', name: 'certificate.pdf' }]);
      expect(res.redirect).toHaveBeenCalledWith('/registration/upload-evidence');
      expect(req.log).toHaveBeenCalledWith(
        'info', 'Saving document: ce**REDACTED**te.pdf in test-category category'
      );
      expect(next).not.toHaveBeenCalled();
      expect(Base.prototype.saveValues).not.toHaveBeenCalled();
    });

    it('passes an error to next and does not store the file when the upload fails', async () => {
      req.files[fieldName] = createFile();
      mockUploadSave.mockRejectedValueOnce(new Error('File upload failed: socket hang up'));

      await instance.saveValues(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Failed to save document: Error: File upload failed: socket hang up'
      }));
      expect(req.sessionModel.set).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('defers to the parent when there is no file to save', async () => {
      const result = await instance.saveValues(req, res, next);

      expect(result).toBe('super-save');
      expect(Base.prototype.saveValues).toHaveBeenCalledWith(req, res, next);
      expect(FileUpload).not.toHaveBeenCalled();
    });
  });
});
