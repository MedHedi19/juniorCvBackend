const mongoose = require('mongoose');
const QuizModule = require('../../../src/models/quizModule');
const UserProgress = require('../../../src/models/userProgress');

const LANGUAGES = ['fr', 'en', 'ar', 'de', 'esp', 'it', 'ko', 'ja', 'zh', 'pt', 'tr', 'ru'];

const localized = (prefix) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, `${prefix}-${language}`]));

const question = {
  order: 0,
  question: localized('question'),
  options: [localized('option-a'), localized('option-b')],
  correct: localized('option-a'),
};

describe('quiz localization schemas', () => {
  test('accepts all 12 locales in quiz questions and options', () => {
    const module = new QuizModule({
      slug: 'localized-quiz',
      order: 0,
      name: 'Localized quiz',
      questions: [question],
    });

    expect(module.validateSync()).toBeUndefined();
    expect(Object.keys(module.questions[0].question.toObject())).toEqual(
      expect.arrayContaining(LANGUAGES)
    );
    expect(Object.keys(module.questions[0].options[0].toObject())).toEqual(
      expect.arrayContaining(LANGUAGES)
    );
  });

  test('keeps every locale in user progress snapshots', () => {
    const userProgress = new UserProgress({
      userId: new mongoose.Types.ObjectId(),
      quizProgress: [
        {
          quizName: 'Localized quiz',
          selectedQuestionSnapshots: [
            {
              question: localized('question'),
              options: [localized('option-a'), localized('option-b')],
              correct: localized('option-a'),
            },
          ],
        },
      ],
    });

    expect(userProgress.validateSync()).toBeUndefined();
    const snapshot = userProgress.quizProgress[0].selectedQuestionSnapshots[0];
    expect(Object.keys(snapshot.question.toObject())).toEqual(expect.arrayContaining(LANGUAGES));
    expect(Object.keys(snapshot.correct.toObject())).toEqual(expect.arrayContaining(LANGUAGES));
  });
});
