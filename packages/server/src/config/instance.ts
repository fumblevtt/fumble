export const INSTANCE = {
  isSignUpEnabled(): boolean {
    return process.env.SIGNUP_ENABLED?.trim().toLowerCase() === 'true';
  },
};
