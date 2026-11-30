'use strict';

const { getApplicantId, updateApplication } = require('../../utils/data-service');
const Model = require('hof/model');

jest.mock('hof/model');

jest.mock('../../config.js', () => {
  const originalModule = jest.requireActual('../../config.js');
  return {
    ...originalModule,
    saveService: {
      protocol: 'http',
      host: '127.0.0.1',
      port: '5000'
    }
  };
});

describe('getApplicantId', () => {
  beforeAll(() => {
    mockRequest = jest.fn().mockResolvedValue({ data: [{ applicant_id: 'applicant-123' }] });
    Model.mockImplementation(() => {
      return {
        _request: mockRequest
      };
    });
  });

  let hofModelMock;

  beforeEach(() => {
    hofModelMock = new Model();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should return the applicant ID when the username exists', async () => {
    const result = await getApplicantId('testuser');

    expect(hofModelMock._request).toHaveBeenCalledWith({
      url: expect.stringContaining('/applicants/username/testuser'),
      method: 'GET'
    });
    expect(result).toBe('applicant-123');
  });

  it('should return null when no applicant ID is found', async () => {
    const mockResponse = {
      data: []
    };
    hofModelMock._request.mockResolvedValue(mockResponse);

    const result = await getApplicantId('nonexistentuser');

    expect(hofModelMock._request).toHaveBeenCalledWith({
      url: expect.stringContaining('/applicants/username/nonexistentuser'),
      method: 'GET'
    });
    expect(result).toBeNull();
  });

  it('should throw when the request fails', async () => {
    const mockError = new Error('Request failed');
    mockError.response = { status: 500, data: { error: 'db down' } };
    hofModelMock._request.mockRejectedValue(mockError);

    await expect(getApplicantId('testuser')).rejects.toThrow(
      'Error retrieving applicant ID: 500 - Request failed; Cause: {"error":"db down"}'
    );

    expect(hofModelMock._request).toHaveBeenCalledWith({
      url: expect.stringContaining('/applicants/username/testuser'),
      method: 'GET'
    });
  });
});

let mockRequest = jest.fn();

describe('updateApplication', () => {
  const applicationData = { applicationId: 7, caseId: 'case-123', statusId: 2 };

  beforeAll(() => {
    Model.mockImplementation(() => ({ _request: mockRequest }));
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2025-06-01T10:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
    mockRequest.mockReset();
  });

  it('patches the application with case, status and submission date and returns its id', async () => {
    mockRequest.mockResolvedValueOnce({ data: [{ id: 7 }] });

    const result = await updateApplication(applicationData);

    expect(result).toBe(7);
    expect(mockRequest).toHaveBeenCalledWith({
      url: 'http://127.0.0.1:5000/applications/7',
      method: 'PATCH',
      data: {
        icasework_case_id: 'case-123',
        status_id: 2,
        submitted_at: '2025-06-01T10:00:00.000Z'
      }
    });
  });

  it.each(['applicationId', 'caseId', 'statusId'])('rejects without a request if %s is missing', async field => {
    await expect(updateApplication({ ...applicationData, [field]: undefined })).rejects.toThrow(
      'Error on updating application:  applicationData must contain applicationId, caseId, and statusId'
    );
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('rejects if the response does not contain an id', async () => {
    mockRequest.mockResolvedValueOnce({ data: [] });

    await expect(updateApplication(applicationData)).rejects.toThrow(
      'Error on updating application:  Id not received in response []'
    );
  });

  it('rejects with the error status, message and response data if the request fails', async () => {
    const error = new Error('Server error');
    error.response = { status: 500, data: { error: 'db down' } };
    mockRequest.mockRejectedValueOnce(error);

    await expect(updateApplication(applicationData)).rejects.toThrow(
      'Error on updating application: 500 - Server error; Cause: {"error":"db down"}'
    );
  });
});
