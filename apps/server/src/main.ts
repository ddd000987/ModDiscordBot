// Order matters: setup.ts fills in the environment, register-console.ts hooks
// the stdin CLI before the bot module runs.
import './setup.ts';
import './register-console.ts';
import '@moddiscordbot/core/bot';
