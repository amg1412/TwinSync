import { validate } from '@forge/manifest';

const result = await validate(false, 'manifest.yml');
for (const error of result.errors ?? []) console.error(error);
if (result.errors?.length) process.exit(1);
console.log('Forge manifest validation passed using the Atlassian SDK.');
