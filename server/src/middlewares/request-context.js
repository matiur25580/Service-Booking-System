import { randomUUID } from "node:crypto";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

export const requestContext = (req, res, next) => {
  const supplied = req.get("x-request-id");
  const requestId = supplied && REQUEST_ID_PATTERN.test(supplied) ? supplied : randomUUID();

  req.id = requestId;
  res.setHeader("x-request-id", requestId);
  next();
};
