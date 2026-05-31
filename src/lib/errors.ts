export const toErrorMessage = (error: unknown) => {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown error";
  }
};

export class AdapterError extends Error {
  constructor(message: string, public code = "ADAPTER_ERROR") {
    super(message);
    this.name = "AdapterError";
  }
}
