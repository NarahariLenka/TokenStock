import { run } from './main';

run(process.argv.slice(2)).then(({ code, out }) => {
  if (out) process.stdout.write(out.endsWith('\n') ? out : out + '\n');
  // `dashboard --foreground` never resolves, so this only runs for finite commands.
  process.exitCode = code;
});
