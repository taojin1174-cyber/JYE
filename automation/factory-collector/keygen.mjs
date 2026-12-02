// 在你自己的电脑上运行一次：node keygen.mjs
// 私钥只放 GitHub Secrets（SIGNING_PRIVATE_KEY），不要发给任何人，也不要保存进仓库。
// 公钥放网站服务端环境变量（FACTORY_INBOX_PUBKEY）。
import crypto from 'node:crypto';
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
console.log('===== 私钥（只放 GitHub Secrets：SIGNING_PRIVATE_KEY）=====');
console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
console.log('===== 公钥（放网站环境变量：FACTORY_INBOX_PUBKEY）=====');
console.log(publicKey.export({ type: 'spki', format: 'pem' }));
