export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body ?? {},
    params: req.params,
    query: req.query
  });

  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message
    }));
    return res.status(400).json({
      success: false,
      message: "Request validation failed.",
      errors: details
    });
  }

  req.validated = result.data;
  next();
};
