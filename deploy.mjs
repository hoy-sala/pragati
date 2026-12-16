import { Client } from 'ssh2';

const host = process.env.DEPLOY_HOST ?? '192.168.1.2';
const username = process.env.DEPLOY_USER ?? 'hoysala';
const password = process.env.DEPLOY_PASSWORD;

if (!password) {
	console.error('DEPLOY_PASSWORD is not set. Export it before running deploy.mjs.');
	process.exit(1);
}

const checkOnly = process.argv.includes('--check');
const command = checkOnly
	? 'cd /opt/apps/pragati && docker compose ps'
	: 'cd /opt/apps/pragati && docker compose build web && docker compose up -d web';

const conn = new Client();

conn.on('ready', () => {
	conn.exec(command, (err, stream) => {
		if (err) {
			console.error('web build failed to start:', err.message);
			conn.end();
			process.exitCode = 1;
			return;
		}
		let o = '';
		stream.on('data', (d) => (o += d.toString()));
		stream.on('close', (code) => {
			console.log((checkOnly ? 'remote check' : 'web build') + ' (exit ' + code + '):\n' + o);
			conn.end();
			if (code !== 0) process.exitCode = 1;
		});
	});
});

conn.on('error', (err) => {
	console.error('SSH connection failed:', err.message);
	process.exitCode = 1;
});

conn.connect({ host, username, password, readyTimeout: 10000 });
