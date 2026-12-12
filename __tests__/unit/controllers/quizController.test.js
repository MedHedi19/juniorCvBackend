const mockFindOne = jest.fn();
const mockSave = jest.fn();
let mockCreatedProgress = null;

jest.mock('../../../../src/models/userProgress', () => {
  return class MockUserProgress {
    constructor(data) {
      Object.assign(this, data);
      this.save = mockSave;
      mockCreatedProgress = this;
    }

    static findOne(...args) {
      return mockFindOne(...args);
    }
  };
});

jest.mock('../../../../src/models/user', () => ({
  findById: jest.fn(),
}));

jest.mock('../../../../src/utils/quizModuleService', () => ({
  MAX_QUESTIONS_PER_ATTEMPT: 10,
  getAllQuizModules: jest.fn(),
  getQuizModuleByOrder: jest.fn(),
  buildQuestionSnapshotsFromIds: jest.fn(() => []),
  buildQuestionSnapshotsFromIndexes: jest.fn(() => []),
  pickRandomQuestionSnapshots: jest.fn((quizModule) =>
    quizModule.questions.map((question) => ({
      questionId: question._id,
      question: question.question,
      options: question.options,
      correct: question.correct,
    }))
  ),
}));

const {
  getAllQuizModules,
  getQuizModuleByOrder,
} = require('../../../../src/utils/quizModuleService');
const {
  startQuiz,
  submitAnswer,
  getQuizResult,
} = require('../../../../src/controllers/quizController');

const LANGUAGES = ['fr', 'en', 'ar', 'de', 'esp', 'it', 'ko', 'ja', 'zh', 'pt', 'tr', 'ru'];

const localized = (prefix) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, `${prefix}-${language}`]));

const createQuestion = (index) => ({
  _id: `question-${index}`,
  order: index,
  question: localized(`question-${index}`),
  options: [localized(`option-${index}-a`), localized(`option-${index}-b`)],
  correct: localized(`option-${index}-a`),
});

const quizModule = {
  _id: 'module-1',
  slug: 'quiz-1',
  version: 1,
  order: 0,
  name: 'Quiz 1',
  questions: [createQuestion(0), createQuestion(1)],
};

const createResponse = () => {
  const response = {};
  response.status = jest.fn(() => response);
  response.json = jest.fn((body) => body);
  return response;
};

const createRequest = (overrides = {}) => ({
  user: { id: 'user-1' },
  params: { quizId: '0' },
  query: {},
  body: {},
  ...overrides,
});

beforeEach(() => {
  mockFindOne.mockImplementation(async () => mockCreatedProgress);
  mockSave.mockResolvedValue(undefined);
  mockCreatedProgress = null;
  getAllQuizModules.mockResolvedValue([quizModule]);
  getQuizModuleByOrder.mockResolvedValue(quizModule);
});

describe('quiz controller language contract', () => {
  test.each(LANGUAGES)('starts a quiz in %s and returns localized content', async (language) => {
    const response = createResponse();

    await startQuiz(
      createRequest({ query: { lang: language } }),
      response
    );

    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).toHaveBeenCalledWith({
      questionIndex: 0,
      question: `question-0-${language}`,
      options: [`option-0-a-${language}`, `option-0-b-${language}`],
      totalQuestions: 2,
      quizName: 'Quiz 1',
    });
  });

  test('falls back to French for an unsupported language', async () => {
    const response = createResponse();

    await startQuiz(
      createRequest({ query: { lang: 'xx' } }),
      response
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'question-0-fr' })
    );
  });
});

describe('quiz controller answer and progress contract', () => {
  test.each(LANGUAGES)('accepts the translated correct answer in %s', async (language) => {
    const startResponse = createResponse();
    await startQuiz(createRequest({ query: { lang: language } }), startResponse);

    const submitResponse = createResponse();
    await submitAnswer(
      createRequest({
        body: {
          questionIndex: 0,
          selectedAnswer: `option-0-a-${language}`,
          lang: language,
        },
      }),
      submitResponse
    );

    expect(submitResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: true,
        correctAnswer: `option-0-a-${language}`,
        currentScore: 1,
        totalQuestions: 2,
        nextQuestion: expect.objectContaining({
          question: `question-1-${language}`,
          options: [`option-1-a-${language}`, `option-1-b-${language}`],
        }),
      })
    );
  });

  test('completes the quiz and advances the current quiz index', async () => {
    const startResponse = createResponse();
    await startQuiz(createRequest({ query: { lang: 'en' } }), startResponse);

    await submitAnswer(
      createRequest({
        body: { questionIndex: 0, selectedAnswer: 'option-0-a-en', lang: 'en' },
      }),
      createResponse()
    );

    const finalResponse = createResponse();
    await submitAnswer(
      createRequest({
        body: { questionIndex: 1, selectedAnswer: 'option-1-b-en', lang: 'en' },
      }),
      finalResponse
    );

    expect(finalResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: false,
        currentScore: 1,
        totalQuestions: 2,
        quizCompleted: true,
        finalScore: 1,
        percentage: 50,
        passed: true,
      })
    );
    expect(mockCreatedProgress.completed).toBe(true);
    expect(mockCreatedProgress.currentQuizIndex).toBe(0);
  });

  test('rejects duplicate answers and invalid question indexes', async () => {
    await startQuiz(createRequest({ query: { lang: 'en' } }), createResponse());

    const firstResponse = createResponse();
    await submitAnswer(
      createRequest({
        body: { questionIndex: 0, selectedAnswer: 'option-0-a-en', lang: 'en' },
      }),
      firstResponse
    );

    const duplicateResponse = createResponse();
    await submitAnswer(
      createRequest({
        body: { questionIndex: 0, selectedAnswer: 'option-0-a-en', lang: 'en' },
      }),
      duplicateResponse
    );
    expect(duplicateResponse.status).toHaveBeenCalledWith(400);
    expect(duplicateResponse.json).toHaveBeenCalledWith({
      message: 'Question already answered',
    });

    const invalidResponse = createResponse();
    await submitAnswer(
      createRequest({
        body: { questionIndex: 99, selectedAnswer: 'anything', lang: 'en' },
      }),
      invalidResponse
    );
    expect(invalidResponse.status).toHaveBeenCalledWith(400);
    expect(invalidResponse.json).toHaveBeenCalledWith({
      message: 'Invalid question index',
    });
  });
});

describe('quiz result language contract', () => {
  test('returns translated question and answers after completion', async () => {
    await startQuiz(createRequest({ query: { lang: 'en' } }), createResponse());
    await submitAnswer(
      createRequest({
        body: { questionIndex: 0, selectedAnswer: 'option-0-a-en', lang: 'en' },
      }),
      createResponse()
    );
    await submitAnswer(
      createRequest({
        body: { questionIndex: 1, selectedAnswer: 'option-1-a-en', lang: 'en' },
      }),
      createResponse()
    );

    const response = createResponse();
    await getQuizResult(createRequest({ query: { lang: 'ko' } }), response);

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        totalQuestions: 2,
        answers: expect.arrayContaining([
          expect.objectContaining({
            question: 'question-0-ko',
            selectedAnswer: 'option-0-a-ko',
            correctAnswer: 'option-0-a-ko',
          }),
        ]),
      })
    );
  });
});
