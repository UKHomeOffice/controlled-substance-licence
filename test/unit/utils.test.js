const {
  getLabel,
  translateOption,
  joinNonEmptyLines,
  formatDate,
  formatCaseDate,
  sanitiseFilename,
  parseOperations,
  findArrayItemByValue,
  isValidPhoneNumber,
  findSatisfiedForkCondition,
  generateErrorMsg,
  clearExpiredApplictions,
  getFieldValuesToFilter,
  resetAllSessions,
  getApplicationFiles
} = require('../../utils');
const config = require('../../config');
const chemicals = require('../../apps/precursor-chemicals/data/chemicals.json');
const tradingReasons = require('../../apps/controlled-drugs/data/trading-reasons.json');
const { utils: { reqres } } = require('hof');
const logger = require('hof/lib/logger')();

const mockModelRequest = jest.fn();

jest.mock('hof/model', () => {
  const ActualModel = jest.requireActual('hof/model');
  return class extends ActualModel {
    constructor(...args) {
      super(...args);
      this._request = (...requestArgs) => mockModelRequest(...requestArgs);
    }
  };
});

jest.mock('hof/lib/logger', () => {
  const mockLogger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn()
  };
  return jest.fn(() => mockLogger);
});

describe('Utilities \'getLabel\'', () => {
  test('returns the label for a single field value', () => {
    expect(getLabel('licensee-type', 'first-time-licensee')).toBe('A first time licensee');
  });

  test('returns comma separated labels for an array of field values', () => {
    expect(getLabel('application-form-type', ['new-application', 'amend-application']))
      .toBe('Start a new application, Amend a pending application');
  });

  test('returns undefined for an empty array of field values', () => {
    expect(getLabel('application-form-type', [])).toBe(undefined);
  });

  test('returns undefined when an unexpected fieldKey parameter is passed', () => {
    expect(getLabel('cheese', 'very-satisfied')).toBe(undefined);
    expect(getLabel(null, 'very-satisfied')).toBe(undefined);
    expect(getLabel(undefined, 'very-satisfied')).toBe(undefined);
  });

  test('returns undefined when an unexpected fieldValue parameter is passed', () => {
    expect(getLabel('satisfaction', 'very-cheese')).toBe(undefined);
    expect(getLabel('satisfaction', null)).toBe(undefined);
    expect(getLabel('satisfaction', undefined)).toBe(undefined);
  });
});

describe('Utilities \'formatDate\'', () => {
  test('reformats a string type date from YYYY-MM-DD to DD MMMM YYYY', () => {
    expect(formatDate('1987-08-14')).toBe('14 August 1987');
  });

  test('reformats a string type date from MM/DD/YYYY to DD MMMM YYYY', () => {
    expect(formatDate('08/14/1987')).toBe('14 August 1987');
  });

  test('return undefined when the parameter cannot be parsed as a date', () => {
    expect(formatDate('hello')).toBe(undefined);
  });

  test('returns undefined when no date is passed', () => {
    expect(formatDate(undefined)).toBe(undefined);
  });
});

describe('Utilities \'translateOption\'', () => {
  test('translates the label key for the field option', () => {
    const req = { translate: jest.fn(() => 'Yes') };

    expect(translateOption(req, 'registered-charity', 'yes')).toBe('Yes');
    expect(req.translate).toHaveBeenCalledWith('fields.registered-charity.options.yes.label');
  });
});

describe('Utilities \'formatCaseDate\'', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('reformats a date to DD/MM/YYYY', () => {
    expect(formatCaseDate('1987-08-14T12:00:00')).toBe('14/08/1987');
  });

  test('returns undefined when no date is passed', () => {
    expect(formatCaseDate(undefined)).toBe(undefined);
    expect(formatCaseDate('')).toBe(undefined);
  });

  test('returns undefined and logs a warning when the date cannot be parsed', () => {
    expect(formatCaseDate('hello')).toBe(undefined);
    expect(logger.warn).toHaveBeenCalledWith('Warning: Failed to format icasework date', expect.any(RangeError));
  });
});

describe('Utilities \'sanitiseFilename\'', () => {
  test('redacts all but the first and last two characters of the filename', () => {
    expect(sanitiseFilename('filename.txt')).toBe('fi**REDACTED**me.txt');
    expect(sanitiseFilename('abcdefghijklmnopqrstuvwxyz.jpg')).toBe('ab**REDACTED**yz.jpg');
  });

  test('uses only the last extension of a multi-dot filename', () => {
    expect(sanitiseFilename('my.archive.tar.gz')).toBe('my**REDACTED**ar.gz');
  });

  test('leaves filenames that are too short or have no extension unchanged', () => {
    expect(sanitiseFilename('abc.pdf')).toBe('abc.pdf');
    expect(sanitiseFilename('filename')).toBe('filename');
  });

  test('returns undefined when no filename is passed', () => {
    expect(sanitiseFilename(undefined)).toBe(undefined);
  });
});

describe('Utilities \'parseOperations\'', () => {
  const req = { translate: jest.fn(key => key.split('.')[3]) };

  test.each([undefined, null, ''])('returns an empty string when standard options are %p', standardOps => {
    expect(parseOperations(req, 'ops', standardOps, 'custom')).toBe('');
  });

  test('translates a single option passed as a string', () => {
    expect(parseOperations(req, 'ops', 'import')).toBe('import');
    expect(req.translate).toHaveBeenCalledWith('fields.ops.options.import.label');
  });

  test('translates and joins multiple options, appending custom text to "other"', () => {
    expect(parseOperations(req, 'ops', ['import', 'other'], 'Storage')).toBe('import, other: Storage');
  });

  test('translates "other" without custom text when none is given', () => {
    expect(parseOperations(req, 'ops', ['other'], '')).toBe('other');
  });
});

describe('Utilities \'findArrayItemByValue\'', () => {
  test('finds the correct chemical object from the list for a correct input', () => {
    expect(findArrayItemByValue(chemicals, 'Ephedrine')).toHaveProperty('label', 'Ephedrine (2939 4100)');
    expect(findArrayItemByValue(chemicals, 'Ephedrine')).toHaveProperty('value', 'Ephedrine');
    expect(findArrayItemByValue(chemicals, 'Ephedrine')).toHaveProperty('category', '1');
    expect(findArrayItemByValue(chemicals, 'Ephedrine')).toHaveProperty('cnCode', '2939 4100');
    expect(findArrayItemByValue(chemicals, 'Ephedrine')).not.toHaveProperty('category', '2');
    expect(findArrayItemByValue(tradingReasons, 'broker')).toHaveProperty('label', 'Broker');
    expect(findArrayItemByValue(tradingReasons, 'broker')).toHaveProperty('value', 'broker');
  });

  test('returns undefined when the chemical cannot be found in list', () => {
    expect(findArrayItemByValue(chemicals, 'mayonnaise')).toBe(undefined);
    expect(findArrayItemByValue(tradingReasons, 'Organised crime')).toBe(undefined);
  });
});

describe('Utilities \'isValidPhoneNumber\'', () => {
  test('returns true when a valid phone number is input', () => {
    expect(isValidPhoneNumber('01632 960000')).toBe(true);
    expect(isValidPhoneNumber('07700 900000')).toBe(true);
    expect(isValidPhoneNumber('+49 89       12345678')).toBe(true);
    expect(isValidPhoneNumber('(555) 555-1234')).toBe(true);
  });

  test('returns false when an invalid phone number is input', () => {
    expect(isValidPhoneNumber('')).toBe(false);
    expect(isValidPhoneNumber('my number is +49 89 12345678')).toBe(false);
    expect(isValidPhoneNumber('12345')).toBe(false);
    expect(isValidPhoneNumber('?01632 960000')).toBe(false);
    expect(isValidPhoneNumber('01632 960000143288')).toBe(false);
  });
});

describe('Utilities \'findSatisfiedForkCondition\'', () => {
  let req;
  let forks;

  beforeEach(() => {
    req = reqres.req();
  });

  test('returns the fork object when a fork condition is satisfied', () => {
    req.sessionModel.set('test-field', 'yes');
    forks = [
      {
        target: '/test',
        condition: {
          field: 'test-field',
          value: 'yes'
        }
      }
    ];

    expect(findSatisfiedForkCondition(req, forks)).toStrictEqual({
      target: '/test',
      condition: {
        field: 'test-field',
        value: 'yes'
      }
    });
  });

  test('returns undefined when no fork condition is satisfied', () => {
    req.sessionModel.set('test-field', 'no');
    forks = [
      {
        target: '/test',
        condition: {
          field: 'test-field',
          value: 'yes'
        }
      }
    ];

    expect(findSatisfiedForkCondition(req, forks)).toBe(undefined);
    req.sessionModel.set('test-field', 'no');
    forks = [];
    expect(findSatisfiedForkCondition(req, forks)).toBe(undefined);
  });

  test('evaluates function conditions with the request', () => {
    const condition = jest.fn(r => r.sessionModel.get('test-field') === 'yes');
    forks = [{ target: '/function', condition }];

    req.sessionModel.set('test-field', 'yes');
    expect(findSatisfiedForkCondition(req, forks)).toBe(forks[0]);
    expect(condition).toHaveBeenCalledWith(req);

    req.sessionModel.set('test-field', 'no');
    expect(findSatisfiedForkCondition(req, forks)).toBe(undefined);
  });

  test('returns undefined when forks is not an array', () => {
    expect(findSatisfiedForkCondition(req, undefined)).toBe(undefined);
    expect(findSatisfiedForkCondition(req, { target: '/test' })).toBe(undefined);
  });
});

describe('Utilities \'generateErrorMsg\'', () => {
  test('Returns a full message when the error object has all properties', () => {
    const mockError = {
      message: 'Some error',
      response: {
        status: 401,
        data: {
          item1: 'one',
          item2: 'two'
        }
      }
    };

    expect(generateErrorMsg(mockError)).toBe(
      '401 - Some error; Cause: {"item1":"one","item2":"two"}'
    );
  });

  test('Returns a shorter message when the error object does not contain data', () => {
    const mockError = {
      message: 'Some error',
      response: {
        status: 401
      }
    };

    expect(generateErrorMsg(mockError)).toBe(
      '401 - Some error; '
    );
  });

  test('Returns error.message only when no response prop is present in the error object', () => {
    const mockError = {
      message: 'Some error'
    };

    expect(generateErrorMsg(mockError)).toBe(
      ' Some error; '
    );
  });
});

describe('clearExpiredApplictions', () => {
  const requestSpy = mockModelRequest;

  afterEach(() => {
    requestSpy.mockReset();
    jest.clearAllMocks();
  });

  test('sends a delete request for expired rows and logs the result', async () => {
    requestSpy.mockResolvedValueOnce({});
    const { protocol, host, port } = config.saveService;

    await clearExpiredApplictions('applications', 'unsubmitted', 'created_at', 28, 'calendar');

    expect(requestSpy).toHaveBeenCalledWith({
      url: `${protocol}://${host}:${port}/applications/clear/unsubmitted/created_at/older/28/calendar`,
      method: 'DELETE'
    });
    expect(logger.info).toHaveBeenCalledWith(
      'Cleared unsubmitted applications where created_at is older than 28 calendar days.'
    );
  });

  test('logs the error without throwing when the request fails', async () => {
    const error = new Error('Server error');
    error.response = { status: 500, data: { error: 'db down' } };
    requestSpy.mockRejectedValueOnce(error);

    await expect(clearExpiredApplictions('applications', 'all', 'updated_at', 10, 'business')).resolves.toBe(undefined);
    expect(logger.error).toHaveBeenCalledWith('500 - Server error; Cause: {"error":"db down"}');
    expect(logger.info).not.toHaveBeenCalled();
  });
});

describe('getFieldValuesToFilter', () => {
  const createReq = value => ({ sessionModel: { get: jest.fn(() => value) } });

  test('returns the selected values for the field, excluding "other"', () => {
    const req = createReq({
      aggregatedValues: [
        { fields: [{ field: 'substance', value: 'Ephedrine' }, { field: 'quantity', value: '10' }] },
        { fields: [{ field: 'substance', value: 'other' }] },
        { fields: [{ field: 'substance', value: 'Ergometrine' }] }
      ]
    });

    expect(getFieldValuesToFilter(req, 'aggregated-substances', 'substance')).toEqual(['Ephedrine', 'Ergometrine']);
    expect(req.sessionModel.get).toHaveBeenCalledWith('aggregated-substances');
  });

  test.each([
    ['the aggregate field is not set', undefined],
    ['there are no aggregated values', { aggregatedValues: [] }]
  ])('returns an empty array when %s', (_, value) => {
    expect(getFieldValuesToFilter(createReq(value), 'aggregated-substances', 'substance')).toEqual([]);
  });
});

describe('resetAllSessions', () => {
  let req;

  beforeEach(() => {
    req = {
      session: {
        'hof-wizard-common': {
          'csrf-secret': 'AYNzwvMhQqQFqRlPc6yNkHYh',
          errors: null,
          steps: ['/']
        },
        'hof-wizard-controlled-drugs': {
          'csrf-secret': 'BXYzwvMhQqQFqRlPc6yNkHYh',
          errors: null,
          steps: ['/step1', '/step2']
        },
        'non-wizard-key': {
          data: 'irrelevant data'
        }
      },
      log: jest.fn()
    };
  });

  it('should reset all session keys that start with "hof-wizard"', () => {
    resetAllSessions(req);

    expect(req.session['hof-wizard-common']).toEqual({});
    expect(req.session['hof-wizard-controlled-drugs']).toEqual({});
  });

  it('should not modify session keys that do not start with "hof-wizard"', () => {
    resetAllSessions(req);

    expect(req.session['non-wizard-key']).toEqual({ data: 'irrelevant data' });
  });

  it('should not throw an error if no keys match the prefix', () => {
    req.session = {
      'non-wizard-key': { data: 'irrelevant data' }
    };

    expect(() => resetAllSessions(req)).not.toThrow();
    expect(req.session['non-wizard-key']).toEqual({ data: 'irrelevant data' });
  });

  it('should log a message indicating the reset operation', () => {
    resetAllSessions(req);

    expect(req.log).toHaveBeenCalledWith('info', "All sessions with prefix 'hof-wizard' have been reset.");
  });

  it('should log and throw an error if the session key prefix is not configured', () => {
    const originalPrefix = config.wizardSessionKeyPrefix;
    config.wizardSessionKeyPrefix = undefined;

    try {
      expect(() => resetAllSessions(req)).toThrow('Session key prefix is not defined in the configuration.');
    } finally {
      config.wizardSessionKeyPrefix = originalPrefix;
    }
    expect(req.log).toHaveBeenCalledWith('error', 'Session key prefix is not defined in the configuration.');
    expect(req.session['hof-wizard-common']).not.toEqual({});
  });
});

describe('getApplicationFiles', () => {
  const req = {
    sessionModel: {
      get: jest.fn().mockReturnValue(['https://file-vault-url.homeoffice.gov.uk/file'])
    }
  };
  let rows;

  it('Returns an empty array if no rows of data were passed', () => {
    rows = [];
    expect(getApplicationFiles(req, rows)).toStrictEqual([]);
    rows = undefined;
    expect(getApplicationFiles(req, rows)).toStrictEqual([]);
  });

  it('Returns an empty array if data was passed but no files were present', () => {
    rows = [
      {
        section: 'About the licence',
        fields: [
          {
            label: 'Reason for chemical application',
            value: 'test-reason',
            step: '/why-chemicals-needed',
            field: 'chemicals-used-for'
          }
        ],
        omitFromPdf: false
      }
    ];
    expect(getApplicationFiles(req, rows)).toStrictEqual([]);
  });

  it('Returns a list of files if they were found in the rows', () => {
    rows = [
      {
        section: 'About the licence',
        fields: [
          {
            label: 'Reason for chemical application',
            value: 'test-reason',
            step: '/why-chemicals-needed',
            field: 'chemicals-used-for'
          }
        ],
        omitFromPdf: false
      },
      {
        section: 'Evidence',
        fields: [
          {
            label: 'Company registration certificate',
            value: 'cert1.png',
            step: '/company-registration-certificate',
            field: 'company-registration-certificate',
            file: true
          },
          {
            label: 'Applicant certificate of good conduct',
            value: 'cert2.png',
            step: '/upload-conduct-certificate',
            field: 'certificate-of-good-conduct',
            file: true
          }
        ],
        omitFromPdf: false
      }
    ];
    expect(getApplicationFiles(req, rows)).toStrictEqual([
      {
        field: 'company-registration-certificate',
        urls: ['https://file-vault-url.homeoffice.gov.uk/file'],
        label: 'Company registration certificate'
      },
      {
        field: 'certificate-of-good-conduct',
        urls: ['https://file-vault-url.homeoffice.gov.uk/file'],
        label: 'Applicant certificate of good conduct'
      }
    ]);
  });

  describe('Utilities \'joinNonEmptyLines\'', () => {
    test('joins non-empty strings with newline', () => {
      expect(joinNonEmptyLines(['a', '', 'b', null, 'c'])).toBe('a\nb\nc');
    });

    test('returns empty string for all empty elements', () => {
      expect(joinNonEmptyLines(['', null, undefined, false])).toBe('');
    });

    test('returns single string if only one non-empty element', () => {
      expect(joinNonEmptyLines(['', 'only', ''])).toBe('only');
    });

    test('returns empty string for empty array', () => {
      expect(joinNonEmptyLines([])).toBe('');
    });
  });
});
