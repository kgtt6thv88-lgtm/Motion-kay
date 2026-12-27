require('dotenv').config();
const { Client, GatewayIntentBits, Partials, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const fs = require('fs');
const path = require('path');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

// ========== CONFIGURATION ==========
const CONFIG = {
  VERIFICATION_CHANNEL_ID: 'ID_DU_SALON_VERIFICATION', // ← à changer
  VERIFIED_ROLE_ID: 'ID_DU_ROLE_VERIFIE',               // ← à changer
  ADMIN_ROLE_ID: 'ID_DU_ROLE_ADMIN',                    // optionnel, pour les commandes admin
  KEYS_FILE: path.join(__dirname, 'keys.json')
};

// ========== GESTION DES CLÉS ==========
function loadKeys() {
  if (!fs.existsSync(CONFIG.KEYS_FILE)) {
    fs.writeFileSync(CONFIG.KEYS_FILE, JSON.stringify({ available: [], used: [] }, null, 2));
  }
  return JSON.parse(fs.readFileSync(CONFIG.KEYS_FILE, 'utf8'));
}

function saveKeys(data) {
  fs.writeFileSync(CONFIG.KEYS_FILE, JSON.stringify(data, null, 2));
}

// ========== ÉVÉNEMENTS ==========
client.once('ready', () => {
  console.log(`Bot connecté en tant que ${client.user.tag}`);
});

// Quand un membre rejoint → on s’assure qu’il n’a pas le rôle vérifié
client.on('guildMemberAdd', async (member) => {
  const verifiedRole = member.guild.roles.cache.get(CONFIG.VERIFIED_ROLE_ID);
  if (verifiedRole && member.roles.cache.has(verifiedRole.id)) {
    await member.roles.remove(verifiedRole).catch(() => {});
  }
});

// Vérification par message
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (message.channel.id !== CONFIG.VERIFICATION_CHANNEL_ID) return;

  const key = message.content.trim();
  if (!key) return;

  // On supprime le message pour que la clé ne reste pas visible
  await message.delete().catch(() => {});

  const data = loadKeys();
  const keyIndex = data.available.findIndex(k => k.toLowerCase() === key.toLowerCase());

  if (keyIndex === -1) {
    // Clé invalide ou déjà utilisée
    const embed = new EmbedBuilder()
      .setColor(0xFF0000)
      .setTitle('❌ Clé invalide')
      .setDescription('Cette clé n’existe pas ou a déjà été utilisée.');
    
    const reply = await message.channel.send({ content: `${message.author}`, embeds: [embed] });
    setTimeout(() => reply.delete().catch(() => {}), 8000);
    return;
  }

  // Clé valide → on la retire des disponibles et on la met dans "used"
  const usedKey = data.available.splice(keyIndex, 1)[0];
  data.used.push({
    key: usedKey,
    userId: message.author.id,
    username: message.author.tag,
    usedAt: new Date().toISOString()
  });
  saveKeys(data);

  // On donne le rôle
  const member = message.member;
  const verifiedRole = message.guild.roles.cache.get(CONFIG.VERIFIED_ROLE_ID);

  if (!verifiedRole) {
    return message.channel.send('Erreur : rôle Vérifié introuvable. Contacte un admin.');
  }

  try {
    await member.roles.add(verifiedRole);
    
    const successEmbed = new EmbedBuilder()
      .setColor(0x00FF00)
      .setTitle('✅ Vérification réussie !')
      .setDescription(`Bienvenue ${message.author} ! Tu as maintenant accès à tout le serveur.`);
    
    const reply = await message.channel.send({ embeds: [successEmbed] });
    setTimeout(() => reply.delete().catch(() => {}), 10000);
  } catch (err) {
    console.error(err);
    message.channel.send('Erreur lors de l’attribution du rôle. Vérifie les permissions du bot.');
  }
});

// ========== COMMANDES ADMIN ==========
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return;

  // !addkeys clé1 clé2 clé3...
  if (message.content.startsWith('!addkeys ')) {
    const keys = message.content.slice(9).trim().split(/\s+/).filter(Boolean);
    if (keys.length === 0) return message.reply('Utilisation : `!addkeys clé1 clé2 ...`');

    const data = loadKeys();
    let added = 0;

    for (const key of keys) {
      if (!data.available.includes(key) && !data.used.some(u => u.key === key)) {
        data.available.push(key);
        added++;
      }
    }

    saveKeys(data);
    message.reply(`✅ ${added} clé(s) ajoutée(s). Total disponibles : ${data.available.length}`);
  }

  // !listkeys
  if (message.content === '!listkeys') {
    const data = loadKeys();
    const embed = new EmbedBuilder()
      .setTitle('🔑 État des clés')
      .addFields(
        { name: 'Disponibles', value: `${data.available.length}`, inline: true },
        { name: 'Utilisées', value: `${data.used.length}`, inline: true }
      )
      .setColor(0x5865F2);
    message.reply({ embeds: [embed] });
  }

  // !genkeys 10
  if (message.content.startsWith('!genkeys ')) {
    const count = parseInt(message.content.split(' ')[1]);
    if (isNaN(count) || count < 1 || count > 50) {
      return message.reply('Utilisation : `!genkeys 10` (max 50)');
    }

    const data = loadKeys();
    const newKeys = [];

    for (let i = 0; i < count; i++) {
      const key = generateKey();
      data.available.push(key);
      newKeys.push(key);
    }

    saveKeys(data);
    message.reply(`✅ ${count} clés générées :\n\`\`\`\n${newKeys.join('\n')}\n\`\`\``);
  }
});

function generateKey(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans caractères ambigus
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

client.login(process.env.TOKEN);
