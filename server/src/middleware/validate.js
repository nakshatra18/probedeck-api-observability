import mongoose from 'mongoose';
import { AppError } from '../utils/errors.js';

export function validate(schema, source = 'body') {
  return (request, _response, next) => {
    const parsed = schema.safeParse(request[source]);
    if (!parsed.success) {
      const message = parsed.error.issues.map((issue) => `${issue.path.join('.') || source}: ${issue.message}`).join('; ');
      return next(new AppError(400, message, 'VALIDATION_ERROR'));
    }
    if (source === 'query') request.validatedQuery = parsed.data;
    else request[source] = parsed.data;
    return next();
  };
}

export function parseObjectId(value, label = 'id') {
  if (!mongoose.isValidObjectId(value)) throw new AppError(400, `Invalid ${label}.`, 'INVALID_ID');
  return new mongoose.Types.ObjectId(value);
}
