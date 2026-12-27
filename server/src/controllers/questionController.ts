import { Response, NextFunction } from 'express';
import { AuthRequest } from '../types';
import Question from '../models/Question';
import { sendSuccess } from '../utils/response';
import { NotFoundError } from '../utils/errors';

// Priority is stored as text, so a database sort would order it alphabetically
const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };
const byPriority = (a: { priority: string }, b: { priority: string }): number =>
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];

export const listQuestions = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { isCompleted, appointmentId, priority } = req.query;

    const filter: any = { userId };
    if (isCompleted !== undefined) {
      filter.isCompleted = isCompleted === 'true';
    }
    if (appointmentId) {
      filter.appointmentId = appointmentId;
    }
    if (priority) {
      filter.priority = priority;
    }

    const questions = await Question.find(filter).sort({ createdAt: -1 });

    sendSuccess(res, questions.sort(byPriority));
  } catch (error) {
    next(error);
  }
};

export const createQuestion = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { text, priority, alignerSetId, journalEntryId, appointmentId } = req.body;

    const question = await Question.create({
      userId,
      text,
      priority: priority || 'medium',
      alignerSetId: alignerSetId || null,
      journalEntryId: journalEntryId || null,
      appointmentId: appointmentId || null,
      isCompleted: false,
    });

    sendSuccess(res, question, 'Question added', 201);
  } catch (error) {
    next(error);
  }
};

export const updateQuestion = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { id } = req.params;
    // Ownership fields can't be changed by the client
    const { _id, userId: _owner, ...updates } = req.body;

    const question = await Question.findOneAndUpdate(
      { _id: id, userId },
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    );

    if (!question) {
      throw new NotFoundError('Question not found');
    }

    sendSuccess(res, question, 'Question updated');
  } catch (error) {
    next(error);
  }
};

export const completeQuestion = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { id } = req.params;
    const { answerNotes } = req.body;

    const question = await Question.findOne({ _id: id, userId });
    if (!question) {
      throw new NotFoundError('Question not found');
    }

    question.isCompleted = true;
    if (answerNotes !== undefined) {
      question.answerNotes = answerNotes;
    }
    await question.save();

    sendSuccess(res, question, 'Question marked completed');
  } catch (error) {
    next(error);
  }
};

export const deleteQuestion = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { id } = req.params;

    const question = await Question.findOneAndDelete({ _id: id, userId });
    if (!question) {
      throw new NotFoundError('Question not found');
    }

    sendSuccess(res, null, 'Question deleted');
  } catch (error) {
    next(error);
  }
};

export const getForAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { appointmentId } = req.params;

    const questions = await Question.find({ userId, appointmentId }).sort({ createdAt: -1 });
    sendSuccess(res, questions.sort(byPriority));
  } catch (error) {
    next(error);
  }
};

export const getUnanswered = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const questions = await Question.find({ userId, isCompleted: false }).sort({ createdAt: -1 });
    sendSuccess(res, questions.sort(byPriority));
  } catch (error) {
    next(error);
  }
};
