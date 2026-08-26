require('dotenv').config();
const express = require('express');
const session = require('express-session');
const axios = require('axios');
const { 
  Client, 
  GatewayIntentBits, 
  EmbedBuilder, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  SlashCommandBuilder, 
  PermissionFlagsBits, 
  ChannelType, 
  REST, 
  Routes 
} = require('discord.js');
const mongoose = require('mongoose');

// Dynamic Discord Support Server Link from .env
const SUPPORT_DISCORD_URL = process.env.SUPPORT_DISCORD_URL || 'https://discord.gg/your-support-server';

// -------------------------------------------------------------
// 1. DATABASE SETUP
// -------------------------------------------------------------
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('🔷 MongoDB Connected Successfully!'))
  .catch((err) => console.error('❌ MongoDB Connection Error:', err));

const ServerConfig = mongoose.model('ServerConfig', new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  premium: { type: Boolean, default: false },
  premiumTier: { type: String, default: 'free' },
  premiumExpiresAt: { type: Date, default: null },
  pendingTxn: { 
    utr: { type: String, default: '' }, 
    tier: { type: String, default: '' }, 
    status: { type: String, default: 'none' }, // none | pending | approved
    submittedAt: Date 
  },
  welcomeEnabled: { type: Boolean, default: true },
  leaveEnabled: { type: Boolean, default: true },
  antiNuke: { type: Boolean, default: false },
  antiLink: { type: Boolean, default: true },
  antiBot: { type: Boolean, default: true },
  welcomeChannel: String,
  leaveChannel: String,
  autoRoleId: String,
  welcomeData: {
    messageText: { type: String, default: 'Welcome {user} to **{server}**! 👋' },
    title: { type: String, default: 'Welcome to the Family' },
    description: { type: String, default: 'Welcome {user} to **{server}**!\n\n╰┈➤ Check rules & announcements!' },
    color: { type: String, default: '#9d4edd' },
    thumbnail: { type: String, default: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=60' },
    banner: { type: String, default: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1000&auto=format&fit=crop&q=60' },
    footer: { type: String, default: '{server} • Welcome ❤️' }
  },
  leaveData: {
    messageText: { type: String, default: '**{username}** just left the server. 😢' },
    title: { type: String, default: 'Goodbye Member' },
    description: { type: String, default: '**{username}** has departed from **{server}**.' },
    color: { type: String, default: '#ED4245' },
    thumbnail: { type: String, default: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=500&auto=format&fit=crop&q=60' },
    banner: { type: String, default: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1000&auto=format&fit=crop&q=60' },
    footer: { type: String, default: '{server} • Farewell 👋' }
  }
}));

// -------------------------------------------------------------
// 2. DISCORD BOT CLIENT & SLASH COMMANDS
// -------------------------------------------------------------
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ]
});

const commands = [
  new SlashCommandBuilder()
    .setName('ob')
    .setDescription('Obsidian Shield suite')
    .addSubcommand(sub => 
      sub.setName('dc')
        .setDescription('👑 [PREMIUM] Auto Server Setup')
        .addStringOption(opt => opt.setName('setup').setDescription('Start Setup').setRequired(true).addChoices({ name: 'Start Setup', value: 'setup' }))
    )
    .addSubcommand(sub => sub.setName('shield').setDescription('Check protection status'))
    .addSubcommand(sub => 
      sub.setName('reactionrole')
        .setDescription('Deploy interactive role button')
        .addRoleOption(opt => opt.setName('role').setDescription('Role').setRequired(true))
        .addStringOption(opt => opt.setName('label').setDescription('Button Text').setRequired(true))
    )
    .addSubcommand(sub => 
      sub.setName('purge')
        .setDescription('Bulk clean messages')
        .addIntegerOption(opt => opt.setName('amount').setDescription('1-100').setRequired(true).setMinValue(1).setMaxValue(100))
    )
    .addSubcommand(sub => 
      sub.setName('timeout')
        .setDescription('Mute member')
        .addUserOption(opt => opt.setName('target').setDescription('Target Member').setRequired(true))
        .addIntegerOption(opt => opt.setName('minutes').setDescription('Minutes').setRequired(true).setMinValue(1))
    ),
  new SlashCommandBuilder()
    .setName('approve-premium')
    .setDescription('👑 [OWNER] Approve server premium plan after UTR check')
    .addStringOption(opt => opt.setName('guildid').setDescription('Server ID').setRequired(true))
    .addStringOption(opt => opt.setName('tier').setDescription('Tier').setRequired(true).addChoices({ name: 'Starter (₹29)', value: 'starter' }, { name: 'Ultimate (₹199)', value: 'ultimate' })),
  new SlashCommandBuilder()
    .setName('reject-premium')
    .setDescription('👑 [OWNER] Reset / Reject server premium')
    .addStringOption(opt => opt.setName('guildid').setDescription('Server ID').setRequired(true))
].map(cmd => cmd.toJSON());

client.once('ready', async () => {
  console.log('🔷 Obsidian Shield ONLINE as ' + client.user.tag);
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  try {
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log('✅ Global Slash Commands Synced!');
  } catch (err) {
    console.error('Command sync error:', err);
  }

  // 28-Day Auto Expiry Loop
  setInterval(async () => {
    try {
      const expiredServers = await ServerConfig.find({
        premium: true,
        premiumExpiresAt: { $lte: new Date() }
      });
      for (const server of expiredServers) {
        server.premium = false;
        server.premiumTier = 'free';
        server.pendingTxn.status = 'none';
        await server.save();
        console.log('⚠️ Plan Expired for Guild ID: ' + server.guildId);
      }
    } catch (e) {
      console.error('Expiry loop error:', e);
    }
  }, 60 * 60 * 1000);
});

// Auto Server Builder Engine
async function executeFullServerSetup(guild) {
  let adminRole = guild.roles.cache.find(r => r.name === 'Admin') || await guild.roles.create({ name: 'Admin', color: 0xED4245, permissions: [PermissionFlagsBits.Administrator] });
  let modRole = guild.roles.cache.find(r => r.name === 'Moderator') || await guild.roles.create({ name: 'Moderator', color: 0x3498DB, permissions: [PermissionFlagsBits.ManageMessages, PermissionFlagsBits.KickMembers, PermissionFlagsBits.ModerateMembers] });
  let memberRole = guild.roles.cache.find(r => r.name === 'Member') || await guild.roles.create({ name: 'Member', color: 0x2ECC71 });

  const infoCat = await guild.channels.create({ name: '📢 INFORMATION', type: ChannelType.GuildCategory, permissionOverwrites: [{ id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.SendMessages] }] });
  const welcomeCh = await guild.channels.create({ name: '👋・welcome', type: ChannelType.GuildText, parent: infoCat.id });
  const leaveCh = await guild.channels.create({ name: '📤・goodbye', type: ChannelType.GuildText, parent: infoCat.id });
  await guild.channels.create({ name: '📜・rules', type: ChannelType.GuildText, parent: infoCat.id });
  await guild.channels.create({ name: '📢・announcements', type: ChannelType.GuildText, parent: infoCat.id });

  const commCat = await guild.channels.create({ name: '💬 COMMUNITY', type: ChannelType.GuildCategory });
  await guild.channels.create({ name: '💬・general-chat', type: ChannelType.GuildText, parent: commCat.id });

  const logsCat = await guild.channels.create({ name: '🛡️ OBSIDIAN LOGS', type: ChannelType.GuildCategory, permissionOverwrites: [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }, { id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel] }] });
  await guild.channels.create({ name: '🛡️・security-logs', type: ChannelType.GuildText, parent: logsCat.id });

  await ServerConfig.findOneAndUpdate(
    { guildId: guild.id },
    { welcomeChannel: welcomeCh.id, leaveChannel: leaveCh.id, autoRoleId: memberRole.id },
    { upsert: true }
  );

  return '🎉 **Full Server Setup Engine Completed!**';
}

// -------------------------------------------------------------
// 3. EXPRESS DASHBOARD SERVER
// -------------------------------------------------------------
const app = express();
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'obsidian_secret_2026',
  resave: false,
  saveUninitialized: false
}));

app.get('/login', (req, res) => {
  res.redirect('https://discord.com/api/oauth2/authorize?client_id=' + process.env.CLIENT_ID + '&redirect_uri=' + encodeURIComponent(process.env.REDIRECT_URI) + '&response_type=code&scope=identify%20guilds');
});

app.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.redirect('/');
  try {
    const tokenRes = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: process.env.REDIRECT_URI
    }), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

    const accessToken = tokenRes.data.access_token;
    const userRes = await axios.get('https://discord.com/api/users/@me', { headers: { Authorization: 'Bearer ' + accessToken } });
    const guildsRes = await axios.get('https://discord.com/api/users/@me/guilds', { headers: { Authorization: 'Bearer ' + accessToken } });

    req.session.user = userRes.data;
    req.session.guilds = guildsRes.data;
    res.redirect('/dashboard');
  } catch (err) {
    res.send('Login Failed! Check Redirect URL.');
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

app.get('/', (req, res) => res.redirect('/dashboard'));

app.get('/dashboard', async (req, res) => {
  if (!req.session.user) return res.redirect('/login');

  const userAdminGuilds = req.session.guilds.filter(g => (BigInt(g.permissions) & BigInt(0x8)) === BigInt(0x8) || g.owner);
  const mutualGuilds = userAdminGuilds.map(g => {
    const inBot = client.guilds.cache.get(g.id);
    return {
      id: g.id,
      name: g.name,
      icon: g.icon ? 'https://cdn.discordapp.com/icons/' + g.id + '/' + g.icon + '.png' : 'https://cdn.discordapp.com/embed/avatars/0.png',
      hasBot: !!inBot
    };
  });

  let selectedGuildId = req.query.guild || mutualGuilds.find(g => g.hasBot)?.id;
  const currentGuild = client.guilds.cache.get(selectedGuildId);
  const botAvatar = client.user ? client.user.displayAvatarURL({ dynamic: true }) : 'https://cdn.discordapp.com/embed/avatars/0.png';
  const userAvatar = req.session.user.avatar ? 'https://cdn.discordapp.com/avatars/' + req.session.user.id + '/' + req.session.user.avatar + '.png' : 'https://cdn.discordapp.com/embed/avatars/0.png';

  let config = null;
  let textChannels = [];
  let roles = [];

  if (currentGuild) {
    config = await ServerConfig.findOne({ guildId: currentGuild.id });
    textChannels = currentGuild.channels.cache.filter(c => c.type === ChannelType.GuildText);
    roles = currentGuild.roles.cache.filter(r => r.id !== currentGuild.id);
  }

  const isWOn = config ? config.welcomeEnabled : true;
  const isLOn = config ? config.leaveEnabled : true;
  const isPrem = config ? config.premium : false;
  const premTier = config ? config.premiumTier : 'free';
  const pendingTxn = config?.pendingTxn || { status: 'none', utr: '' };

  const wData = config?.welcomeData || { messageText: 'Welcome {user} to **{server}**!', title: 'Welcome', description: 'Welcome {user} to **{server}**!', color: '#9d4edd', thumbnail: '', banner: '', footer: '{server}' };
  const lData = config?.leaveData || { messageText: '**{username}** left.', title: 'Goodbye', description: '**{username}** left **{server}**.', color: '#ED4245', thumbnail: '', banner: '', footer: '{server}' };

  let wChanOpts = '<option value="">-- Select Channel --</option>';
  let lChanOpts = '<option value="">-- Select Channel --</option>';
  textChannels.forEach(c => {
    wChanOpts += '<option value="' + c.id + '" ' + (config?.welcomeChannel === c.id ? 'selected' : '') + '>#' + c.name + '</option>';
    lChanOpts += '<option value="' + c.id + '" ' + (config?.leaveChannel === c.id ? 'selected' : '') + '>#' + c.name + '</option>';
  });

  let roleOpts = '<option value="">-- Select Auto Role --</option>';
  roles.forEach(r => {
    roleOpts += '<option value="' + r.id + '" ' + (config?.autoRoleId === r.id ? 'selected' : '') + '>@' + r.name + '</option>';
  });

  let serverListHtml = '';
  mutualGuilds.forEach(g => {
    if (g.hasBot) {
      serverListHtml += '<a href="/dashboard?guild=' + g.id + '" class="server-item ' + (g.id === selectedGuildId ? 'active' : '') + '"><img src="' + g.icon + '" class="server-icon-mini"><span class="server-name-mini">' + g.name + '</span></a>';
    } else {
      const inviteUrl = 'https://discord.com/api/oauth2/authorize?client_id=' + process.env.CLIENT_ID + '&guild_id=' + g.id + '&permissions=8&scope=bot%20applications.commands';
      serverListHtml += '<a href="' + inviteUrl + '" target="_blank" class="server-item"><img src="' + g.icon + '" class="server-icon-mini"><span class="server-name-mini">' + g.name + '</span><span class="invite-badge">+ ADD</span></a>';
    }
  });

  let statusBadge = '<span class="status-pill status-free">FREE TIER</span>';
  if (isPrem) {
    statusBadge = '<span class="status-pill status-active">' + premTier.toUpperCase() + ' (ACTIVE)</span>';
  } else if (pendingTxn.status === 'pending') {
    statusBadge = '<span class="status-pill status-pending">⏳ PENDING VERIFICATION (UTR: ' + pendingTxn.utr + ')</span>';
  }

  res.send(`
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8">
    <title>Obsidian Dashboard — ${currentGuild ? currentGuild.name : 'Select Server'}</title>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>
      :root { --primary: #9d4edd; --primary-glow: rgba(157, 78, 221, 0.4); --accent: #ff007f; --bg: #07080b; --card: rgba(18, 20, 29, 0.85); --border: rgba(255, 255, 255, 0.08); }
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Plus Jakarta Sans', sans-serif; }
      body { background: #07080b; color: #e2e8f0; display: flex; height: 100vh; overflow: hidden; }
      .sidebar { width: 290px; background: #0c0e14; padding: 20px; border-right: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px; }
      .brand-box { display: flex; align-items: center; gap: 10px; padding-bottom: 15px; border-bottom: 1px solid var(--border); }
      .brand-box img { width: 34px; height: 34px; border-radius: 8px; border: 1.5px solid var(--primary); }
      .brand-box span { font-weight: 800; font-size: 16px; color: #fff; }
      .user-profile { display: flex; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid var(--border); margin-bottom: 6px; }
      .user-avatar { width: 34px; height: 34px; border-radius: 50%; border: 2px solid var(--primary); }
      .server-title { font-size: 11px; font-weight: 800; color: #64748b; text-transform: uppercase; margin: 8px 0 4px; }
      .servers-container { max-height: 140px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
      .server-item { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 10px; text-decoration: none; color: #94a3b8; font-size: 13px; font-weight: 600; }
      .server-item.active { background: rgba(157, 78, 221, 0.2); color: #fff; border-left: 3px solid var(--primary); }
      .server-icon-mini { width: 26px; height: 26px; border-radius: 6px; }
      .invite-badge { background: #5865F2; color: #fff; font-size: 9px; padding: 2px 6px; border-radius: 4px; font-weight: 700; }
      .nav-item { padding: 12px 14px; border-radius: 10px; cursor: pointer; color: #94a3b8; font-weight: 600; font-size: 13.5px; display: flex; align-items: center; justify-content: space-between; }
      .nav-item:hover { background: rgba(255, 255, 255, 0.05); color: #fff; }
      .nav-item.active { background: linear-gradient(90deg, rgba(157, 78, 221, 0.2), transparent); color: #fff; border-left: 3px solid var(--primary); }
      .main { flex: 1; display: flex; overflow: hidden; }
      .editor-pane { flex: 1.1; padding: 30px; overflow-y: auto; border-right: 1px solid var(--border); }
      .preview-pane { flex: 1.1; padding: 30px; background: #090a0f; display: flex; flex-direction: column; align-items: center; overflow-y: auto; }
      .tab-content { display: none; }
      .tab-content.active { display: block; }
      .glass-card { background: var(--card); border: 1px solid var(--border); padding: 22px; border-radius: 16px; margin-bottom: 20px; }
      .form-group { margin-bottom: 15px; }
      label { display: block; font-size: 11px; font-weight: 700; color: #94a3b8; margin-bottom: 5px; text-transform: uppercase; }
      input, textarea, select { width: 100%; background: #050608; border: 1px solid var(--border); padding: 10px 14px; border-radius: 8px; color: #fff; font-size: 13.5px; outline: none; }
      textarea { resize: vertical; min-height: 80px; }
      .switch-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
      .toggle-switch { position: relative; width: 48px; height: 24px; }
      .toggle-switch input { opacity: 0; width: 0; height: 0; }
      .slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: #334155; transition: .3s; border-radius: 34px; }
      .slider:before { position: absolute; content: ""; height: 16px; width: 16px; left: 4px; bottom: 4px; background-color: white; transition: .3s; border-radius: 50%; }
      input:checked + .slider { background-color: #22c55e; }
      input:checked + .slider:before { transform: translateX(24px); }
      .btn { padding: 12px 24px; border-radius: 10px; border: none; font-weight: 700; cursor: pointer; font-size: 13.5px; transition: 0.3s; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
      .btn-save { background: linear-gradient(135deg, #9d4edd, #ff007f); color: #fff; }
      .btn-test { background: rgba(255, 255, 255, 0.08); color: #fff; border: 1px solid var(--border); }
      .btn-dc { background: #5865F2; color: #fff; }
      .btn-dc:hover { background: #4752c4; }
      .discord-mock { width: 100%; max-width: 480px; background: #313338; border-radius: 12px; padding: 18px; }
      .mock-embed { border-left: 4px solid var(--primary); background: #2b2d31; border-radius: 4px; padding: 12px; margin-top: 8px; }
      .modal { display: none; position: fixed; z-index: 1000; left: 0; top: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.85); backdrop-filter: blur(8px); align-items: center; justify-content: center; }
      .modal-box { background: #12141d; border: 1px solid var(--border); border-radius: 20px; padding: 26px; width: 430px; text-align: center; }
      .qr-img { width: 190px; height: 190px; border-radius: 12px; margin: 12px auto; background: #fff; padding: 8px; }
      .status-pill { padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 800; text-transform: uppercase; }
      .status-active { background: rgba(34, 197, 94, 0.2); color: #22c55e; border: 1px solid #22c55e; }
      .status-pending { background: rgba(234, 179, 8, 0.2); color: #eab308; border: 1px solid #eab308; }
      .status-free { background: rgba(255, 255, 255, 0.1); color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="sidebar">
      <div class="brand-box">
        <img src="${botAvatar}" alt="Logo">
        <span>Obsidian Shield</span>
      </div>
      <div class="user-profile">
        <div style="display:flex; align-items:center; gap:8px;">
          <img src="${userAvatar}" class="user-avatar">
          <div style="font-weight:700; font-size:13px; color:#fff;">${req.session.user.username}</div>
        </div>
        <a href="/logout" style="color:#ef4444; font-size:11px; text-decoration:none; font-weight:700;">Logout</a>
      </div>

      <div class="server-title">SELECT SERVER</div>
      <div class="servers-container">${serverListHtml}</div>

      <div class="server-title">MODULES</div>
      <div class="nav-item active" onclick="switchTab('welcome', this)">👋 Welcome Studio</div>
      <div class="nav-item" onclick="switchTab('leave', this)">📤 Goodbye Studio</div>
      <div class="nav-item" onclick="switchTab('reaction', this)">🎭 Reaction Roles</div>
      <div class="nav-item" onclick="switchTab('security', this)">🛡️ Security & Logs</div>
      <div class="nav-item" onclick="switchTab('upgrade', this)" style="color:#f59e0b;">👑 Premium & Billing</div>

      <div style="margin-top:auto; padding-top:15px; border-top:1px solid var(--border);">
        <a href="${SUPPORT_DISCORD_URL}" target="_blank" class="btn btn-dc" style="width:100%; font-size:12.5px;">
          💬 Join Discord Support
        </a>
      </div>
    </div>

    <div class="main">
      ${!currentGuild ? `
        <div style="flex:1; display:flex; align-items:center; justify-content:center;"><h2>Select a server from the sidebar</h2></div>
      ` : `
        <div class="editor-pane">
          
          <!-- Welcome Tab -->
          <div id="tab-welcome" class="tab-content active">
            <h3 style="font-size:19px; margin-bottom:15px;">👋 Welcome Studio</h3>
            <div class="glass-card">
              <div class="switch-header">
                <div><b>Welcome Enabled</b><br><span style="font-size:11px; color:#94a3b8;">Send automated cards on join</span></div>
                <label class="toggle-switch"><input type="checkbox" id="wToggle" ${isWOn ? 'checked' : ''}><span class="slider"></span></label>
              </div>
              <div class="form-group"><label>Target Channel</label><select id="wChannel">${wChanOpts}</select></div>
              <div class="form-group"><label>Auto-Role</label><select id="wRole">${roleOpts}</select></div>
              <div class="form-group"><label>Mention Content</label><input type="text" id="inpMsg" value="${wData.messageText}"></div>
              <div class="form-group"><label>Card Title</label><input type="text" id="inpTitle" value="${wData.title}"></div>
              <div class="form-group"><label>Card Description</label><textarea id="inpDesc">${wData.description}</textarea></div>
              <div class="form-group"><label>Accent Color</label><input type="color" id="inpColor" value="${wData.color}"></div>
              <div class="form-group"><label>Thumbnail URL</label><input type="text" id="inpThumb" value="${wData.thumbnail}"></div>
              <div class="form-group"><label>Banner URL</label><input type="text" id="inpBanner" value="${wData.banner}"></div>
              <div class="form-group"><label>Footer Text</label><input type="text" id="inpFooter" value="${wData.footer}"></div>
              <div style="display:flex; gap:10px;"><button class="btn btn-save" onclick="saveWelcome('${currentGuild.id}')">💾 Save</button><button class="btn btn-test" onclick="sendTestWelcome('${currentGuild.id}')">🚀 Send Test</button></div>
            </div>
          </div>

          <!-- Leave Tab -->
          <div id="tab-leave" class="tab-content">
            <h3 style="font-size:19px; margin-bottom:15px;">📤 Goodbye Studio</h3>
            <div class="glass-card">
              <div class="switch-header">
                <div><b>Goodbye Enabled</b><br><span style="font-size:11px; color:#94a3b8;">Send automated cards on leave</span></div>
                <label class="toggle-switch"><input type="checkbox" id="lToggle" ${isLOn ? 'checked' : ''}><span class="slider"></span></label>
              </div>
              <div class="form-group"><label>Target Channel</label><select id="lChannel">${lChanOpts}</select></div>
              <div class="form-group"><label>Mention Content</label><input type="text" id="lMsg" value="${lData.messageText}"></div>
              <div class="form-group"><label>Card Title</label><input type="text" id="lTitle" value="${lData.title}"></div>
              <div class="form-group"><label>Card Description</label><textarea id="lDesc">${lData.description}</textarea></div>
              <div class="form-group"><label>Accent Color</label><input type="color" id="lColor" value="${lData.color}"></div>
              <div class="form-group"><label>Thumbnail URL</label><input type="text" id="lThumb" value="${lData.thumbnail}"></div>
              <div class="form-group"><label>Banner URL</label><input type="text" id="lBanner" value="${lData.banner}"></div>
              <div class="form-group"><label>Footer Text</label><input type="text" id="lFooter" value="${lData.footer}"></div>
              <div style="display:flex; gap:10px;"><button class="btn btn-save" onclick="saveLeave('${currentGuild.id}')">💾 Save</button><button class="btn btn-test" onclick="sendTestLeave('${currentGuild.id}')">🚀 Send Test</button></div>
            </div>
          </div>

          <!-- Reaction Roles -->
          <div id="tab-reaction" class="tab-content">
            <h3 style="font-size:19px; margin-bottom:15px;">🎭 Reaction Roles Panel</h3>
            <div class="glass-card">
              <p style="color:#94a3b8; font-size:13px; margin-bottom:15px;">Execute inside Discord directly:</p>
              <code>/ob reactionrole role:@Role label:Verify / Claim</code>
            </div>
          </div>

          <!-- Security Tab -->
          <div id="tab-security" class="tab-content">
            <h3 style="font-size:19px; margin-bottom:15px;">🛡️ Security Core</h3>
            <div class="glass-card">
              <p>🔗 <b>Anti-Link Defense:</b> Active</p>
              <p style="margin-top:8px;">🤖 <b>Anti-Bot Raid:</b> Active</p>
            </div>
          </div>

          <!-- Upgrade & Premium Features Tab -->
          <div id="tab-upgrade" class="tab-content">
            <h3 style="font-size:19px; margin-bottom:15px;">👑 Obsidian Shield Premium Portal (28 Days)</h3>
            <div class="glass-card">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
                <div>
                  <span style="font-size:13px; color:#94a3b8;">Server Status: </span>
                  ${statusBadge}
                </div>
                <button class="btn btn-test" style="font-size:11px; padding:6px 12px;" onclick="resetServerToFree('${currentGuild.id}')">🔄 Reset to Free</button>
              </div>

              <!-- Unlocked Suite -->
              ${isPrem ? `
                <div style="background:rgba(157,78,221,0.08); border:1px solid var(--primary); padding:20px; border-radius:14px; margin-bottom:25px;">
                  <h4 style="color:#a855f7; font-size:16px; margin-bottom:12px;">⚡ Unlocked Premium Suite Controls</h4>
                  
                  <div class="switch-header" style="margin-bottom:15px;">
                    <div>
                      <b>Instant 0s Anti-Nuke Engine</b>
                      <div style="font-size:11px; color:#94a3b8;">Zero-delay punishment on channel/role delete</div>
                    </div>
                    <label class="toggle-switch">
                      <input type="checkbox" id="antiNukeToggle" ${config.antiNuke ? 'checked' : ''} onchange="toggleAntiNuke('${currentGuild.id}')">
                      <span class="slider"></span>
                    </label>
                  </div>

                  <div style="margin-top:15px; padding-top:12px; border-top:1px solid var(--border);">
                    <div style="font-weight:700; margin-bottom:4px;">🤖 1-Click Auto Server Setup (/ob dc setup)</div>
                    <p style="font-size:12px; color:#94a3b8; margin-bottom:10px;">Instantly build all categories, admin/mod roles, rules and security logs.</p>
                    <button class="btn btn-save" onclick="triggerAutoSetup('${currentGuild.id}')">🚀 Execute Full Server Setup</button>
                  </div>

                  <div style="margin-top:15px; padding-top:12px; border-top:1px solid var(--border);">
                    <div style="font-weight:700; margin-bottom:4px;">💾 Server Cloud Snapshot</div>
                    <p style="font-size:12px; color:#94a3b8; margin-bottom:10px;">Backup and restore roles/channels from cloud vault.</p>
                    <div style="display:flex; gap:10px;">
                      <button class="btn btn-test" onclick="alert('Execute in Discord: /ob backup action:Save Snapshot')">📥 Create Cloud Snapshot</button>
                      <button class="btn btn-test" onclick="alert('Execute in Discord: /ob backup action:Load Snapshot')">🔄 Restore Snapshot</button>
                    </div>
                  </div>
                </div>
              ` : ''}

              <!-- Pricing Plans -->
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:15px;">
                <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border); padding:20px; border-radius:12px;">
                  <h4 style="color:#60a5fa;">Starter Tier</h4>
                  <div style="font-size:22px; font-weight:800; margin:10px 0;">₹29 <span style="font-size:12px; color:#94a3b8;">/ 28 Days</span></div>
                  <ul style="font-size:12px; color:#94a3b8; list-style:none; margin-bottom:15px; display:flex; flex-direction:column; gap:4px;">
                    <li>• Unlimited Reaction Roles</li>
                    <li>• Fast Anti-Link & Anti-Bot</li>
                    <li>• 3 Cloud Snapshot Backups</li>
                  </ul>
                  <button class="btn btn-save" style="width:100%;" onclick="openGPayModal('${currentGuild.id}', 'starter', 29)">Pay ₹29 with GPay</button>
                </div>

                <div style="background:rgba(157,78,221,0.1); border:1px solid var(--primary); padding:20px; border-radius:12px;">
                  <h4 style="color:#ff007f;">👑 Ultimate Tier</h4>
                  <div style="font-size:22px; font-weight:800; margin:10px 0;">₹199 <span style="font-size:12px; color:#94a3b8;">/ 28 Days</span></div>
                  <ul style="font-size:12px; color:#94a3b8; list-style:none; margin-bottom:15px; display:flex; flex-direction:column; gap:4px;">
                    <li>• <b>Auto Server Builder (/ob dc setup)</b></li>
                    <li>• <b>0s Zero-Delay Anti-Nuke Shield</b></li>
                    <li>• Unlimited Cloud Snapshots</li>
                  </ul>
                  <button class="btn btn-save" style="width:100%; background:linear-gradient(135deg,#ff007f,#9d4edd);" onclick="openGPayModal('${currentGuild.id}', 'ultimate', 199)">Unlock Ultimate ₹199</button>
                </div>
              </div>
            </div>
          </div>

        </div>

        <div class="preview-pane">
          <h3 style="font-size:18px; margin-bottom:4px;">👁️ Live Simulation</h3>
          <p style="color:#64748b; font-size:12px; margin-bottom:20px;">Server: ${currentGuild.name}</p>
          <div class="discord-mock">
            <div style="font-size:13.5px;" id="prevMsg"></div>
            <div class="mock-embed" id="prevEmbed">
              <div style="display:flex; justify-content:space-between; gap:10px;">
                <div>
                  <div style="font-weight:700; font-size:15px;" id="prevTitle"></div>
                  <div style="font-size:13px; color:#dbdee1; white-space:pre-line; margin-top:4px;" id="prevDesc"></div>
                </div>
                <img id="prevThumb" style="width:65px; height:65px; border-radius:6px; display:none;">
              </div>
              <img id="prevBanner" style="width:100%; border-radius:6px; margin-top:10px; display:none;">
              <div style="font-size:11px; color:#949ba4; margin-top:8px;" id="prevFooter"></div>
            </div>
          </div>
        </div>
      `}
    </div>

    <!-- GPay Modal with Direct Discord Support Button -->
    <div id="gpayModal" class="modal">
      <div class="modal-box">
        <h3 style="font-size:19px;">📱 GPay / UPI Fast Checkout</h3>
        <p style="color:#94a3b8; font-size:12.5px; margin-top:3px;">Scan & Pay via any UPI App</p>
        <img id="modalQr" class="qr-img" src="" alt="QR">
        
        <div style="background:rgba(255,255,255,0.05); padding:8px; border-radius:8px; margin-bottom:12px;">
          <div style="font-size:11px; color:#94a3b8;">UPI ID:</div>
          <div style="font-weight:700; font-size:13.5px; color:#22c55e;">svivekrao143-1@oksbi</div>
        </div>

        <div style="text-align:left; margin-bottom:12px;">
          <label style="font-size:10.5px; color:#94a3b8;">ENTER 12-DIGIT TRANSACTION UTR / REF NO:</label>
          <input type="text" id="inpUtr" placeholder="Enter valid UTR number" style="margin-top:3px;">
        </div>

        <div style="display:flex; flex-direction:column; gap:8px;">
          <button class="btn btn-save" style="width:100%;" onclick="submitPayment()">Submit UTR for Approval</button>
          
          <a href="${SUPPORT_DISCORD_URL}" target="_blank" class="btn btn-dc" style="width:100%;">
            💬 Join Discord Support for Instant Verification
          </a>

          <button class="btn btn-test" style="width:100%;" onclick="closeGPayModal()">Cancel</button>
        </div>
      </div>
    </div>

    <script>
      let currentTab = 'welcome';
      let selectedGId = '';
      let selectedPlan = '';
      const serverName = "${currentGuild ? currentGuild.name.replace(/"/g, '\\"') : 'Server'}";

      function switchTab(tab, el) {
        currentTab = tab;
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
        if (el) el.classList.add('active');
        document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
        document.getElementById('tab-' + tab).classList.add('active');
        updatePreview();
      }

      function updatePreview() {
        if (!document.getElementById('prevMsg')) return;
        if (currentTab === 'leave') {
          document.getElementById('prevMsg').innerText = document.getElementById('lMsg').value.replace(/{username}/g, 'MemberUser').replace(/{server}/g, serverName);
          document.getElementById('prevTitle').innerText = document.getElementById('lTitle').value;
          document.getElementById('prevDesc').innerText = document.getElementById('lDesc').value.replace(/{username}/g, 'MemberUser').replace(/{server}/g, serverName);
          document.getElementById('prevEmbed').style.borderLeftColor = document.getElementById('lColor').value;
          document.getElementById('prevFooter').innerText = document.getElementById('lFooter').value.replace(/{server}/g, serverName);
        } else {
          document.getElementById('prevMsg').innerText = document.getElementById('inpMsg').value.replace(/{user}/g, '@MemberUser').replace(/{server}/g, serverName);
          document.getElementById('prevTitle').innerText = document.getElementById('inpTitle').value;
          document.getElementById('prevDesc').innerText = document.getElementById('inpDesc').value.replace(/{user}/g, '@MemberUser').replace(/{server}/g, serverName);
          document.getElementById('prevEmbed').style.borderLeftColor = document.getElementById('inpColor').value;
          document.getElementById('prevFooter').innerText = document.getElementById('inpFooter').value.replace(/{server}/g, serverName);
        }
      }

      document.querySelectorAll('input, textarea').forEach(el => el.addEventListener('input', updatePreview));
      updatePreview();

      async function saveWelcome(guildId) {
        const payload = {
          guildId,
          welcomeEnabled: document.getElementById('wToggle').checked,
          welcomeChannel: document.getElementById('wChannel').value,
          autoRoleId: document.getElementById('wRole').value,
          welcomeData: {
            messageText: document.getElementById('inpMsg').value,
            title: document.getElementById('inpTitle').value,
            description: document.getElementById('inpDesc').value,
            color: document.getElementById('inpColor').value,
            thumbnail: document.getElementById('inpThumb').value,
            banner: document.getElementById('inpBanner').value,
            footer: document.getElementById('inpFooter').value
          }
        };
        const res = await fetch('/api/save-welcome', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const d = await res.json();
        alert(d.msg);
      }

      async function saveLeave(guildId) {
        const payload = {
          guildId,
          leaveEnabled: document.getElementById('lToggle').checked,
          leaveChannel: document.getElementById('lChannel').value,
          leaveData: {
            messageText: document.getElementById('lMsg').value,
            title: document.getElementById('lTitle').value,
            description: document.getElementById('lDesc').value,
            color: document.getElementById('lColor').value,
            thumbnail: document.getElementById('lThumb').value,
            banner: document.getElementById('lBanner').value,
            footer: document.getElementById('lFooter').value
          }
        };
        const res = await fetch('/api/save-leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const d = await res.json();
        alert(d.msg);
      }

      async function sendTestWelcome(guildId) {
        const res = await fetch('/api/test-welcome', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId }) });
        const d = await res.json();
        alert(d.msg);
      }

      async function sendTestLeave(guildId) {
        const res = await fetch('/api/test-leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId }) });
        const d = await res.json();
        alert(d.msg);
      }

      async function toggleAntiNuke(guildId) {
        const val = document.getElementById('antiNukeToggle').checked;
        const res = await fetch('/api/toggle-antinuke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId, antiNuke: val }) });
        const d = await res.json();
        alert(d.msg);
      }

      async function triggerAutoSetup(guildId) {
        if (!confirm('This will create channels, categories and roles. Proceed?')) return;
        const res = await fetch('/api/trigger-setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId }) });
        const d = await res.json();
        alert(d.msg);
      }

      async function resetServerToFree(guildId) {
        if (!confirm('Reset this server to FREE tier?')) return;
        const res = await fetch('/api/reset-free', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId }) });
        const d = await res.json();
        alert(d.msg);
        window.location.reload();
      }

      function openGPayModal(guildId, plan, amount) {
        selectedGId = guildId;
        selectedPlan = plan;
        const upiUri = encodeURIComponent('upi://pay?pa=svivekrao143-1@oksbi&pn=ObsidianPulse&am=' + amount + '&cu=INR');
        document.getElementById('modalQr').src = 'https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=' + upiUri;
        document.getElementById('gpayModal').style.display = 'flex';
      }

      function closeGPayModal() {
        document.getElementById('gpayModal').style.display = 'none';
      }

      async function submitPayment() {
        const utr = document.getElementById('inpUtr').value.trim();
        if (utr.length < 8) return alert('Please enter a valid UTR transaction number!');
        
        const res = await fetch('/api/submit-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId: selectedGId, plan: selectedPlan, utr })
        });
        const d = await res.json();
        alert(d.msg);
        closeGPayModal();
        window.location.reload();
      }
    </script>
  </body>
  </html>
  `);
});

// API Endpoints
app.post('/api/save-welcome', async (req, res) => {
  const { guildId, welcomeEnabled, welcomeChannel, autoRoleId, welcomeData } = req.body;
  await ServerConfig.findOneAndUpdate({ guildId }, { welcomeEnabled, welcomeChannel, autoRoleId, welcomeData }, { upsert: true });
  res.json({ msg: '✅ Welcome configuration saved!' });
});

app.post('/api/save-leave', async (req, res) => {
  const { guildId, leaveEnabled, leaveChannel, leaveData } = req.body;
  await ServerConfig.findOneAndUpdate({ guildId }, { leaveEnabled, leaveChannel, leaveData }, { upsert: true });
  res.json({ msg: '✅ Goodbye configuration saved!' });
});

app.post('/api/toggle-antinuke', async (req, res) => {
  const { guildId, antiNuke } = req.body;
  await ServerConfig.findOneAndUpdate({ guildId }, { antiNuke }, { upsert: true });
  res.json({ msg: '✅ Anti-Nuke state: ' + (antiNuke ? 'ACTIVE (0s Defense)' : 'DISABLED') });
});

app.post('/api/trigger-setup', async (req, res) => {
  const guild = client.guilds.cache.get(req.body.guildId);
  if (!guild) return res.status(400).json({ msg: 'Guild not found!' });
  const conf = await ServerConfig.findOne({ guildId: guild.id });
  if (!conf || !conf.premium || conf.premiumTier !== 'ultimate') {
    return res.status(403).json({ msg: '👑 Ultimate Plan required for Auto Server Setup!' });
  }
  const msg = await executeFullServerSetup(guild);
  res.json({ msg });
});

app.post('/api/reset-free', async (req, res) => {
  await ServerConfig.findOneAndUpdate(
    { guildId: req.body.guildId },
    { premium: false, premiumTier: 'free', 'pendingTxn.status': 'none', 'pendingTxn.utr': '' },
    { upsert: true }
  );
  res.json({ msg: '✅ Server has been reset to FREE tier.' });
});

app.post('/api/test-welcome', async (req, res) => {
  const guild = client.guilds.cache.get(req.body.guildId);
  if (!guild) return res.status(400).json({ msg: 'Server not found!' });
  const config = await ServerConfig.findOne({ guildId: guild.id });
  const targetChannel = config?.welcomeChannel ? guild.channels.cache.get(config.welcomeChannel) : guild.channels.cache.find(c => c.type === ChannelType.GuildText);
  if (!targetChannel) return res.status(400).json({ msg: 'Please select a welcome channel!' });

  const w = config?.welcomeData || {};
  const embed = new EmbedBuilder().setColor(w.color || 0x9d4edd).setTitle(w.title || 'Welcome').setDescription((w.description || 'Welcome!').replace(/{user}/g, '<@' + client.user.id + '>').replace(/{server}/g, guild.name));
  await targetChannel.send({ content: (w.messageText || 'Welcome!').replace(/{user}/g, '<@' + client.user.id + '>').replace(/{server}/g, guild.name), embeds: [embed] });
  res.json({ msg: '✅ Sent Test Welcome message!' });
});

app.post('/api/test-leave', async (req, res) => {
  const guild = client.guilds.cache.get(req.body.guildId);
  if (!guild) return res.status(400).json({ msg: 'Server not found!' });
  const config = await ServerConfig.findOne({ guildId: guild.id });
  const targetChannel = config?.leaveChannel ? guild.channels.cache.get(config.leaveChannel) : guild.channels.cache.find(c => c.type === ChannelType.GuildText);
  if (!targetChannel) return res.status(400).json({ msg: 'Please select a goodbye channel!' });

  const l = config?.leaveData || {};
  const embed = new EmbedBuilder().setColor(l.color || 0xED4245).setTitle(l.title || 'Goodbye').setDescription((l.description || 'Goodbye!').replace(/{username}/g, client.user.username).replace(/{server}/g, guild.name));
  await targetChannel.send({ content: (l.messageText || 'Goodbye!').replace(/{username}/g, client.user.username).replace(/{server}/g, guild.name), embeds: [embed] });
  res.json({ msg: '✅ Sent Test Goodbye message!' });
});

app.post('/api/submit-payment', async (req, res) => {
  const { guildId, plan, utr } = req.body;
  await ServerConfig.findOneAndUpdate(
    { guildId },
    {
      premium: false,
      premiumTier: 'free',
      pendingTxn: { utr, tier: plan, status: 'pending', submittedAt: new Date() }
    },
    { upsert: true }
  );

  res.json({ msg: '⏳ UTR: ' + utr + ' submitted! Join our Discord Support server for instant activation.' });
});

// Slash Command Interactions
client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'approve-premium') {
        if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) return interaction.reply({ content: '❌ Admin only.', ephemeral: true });
        
        const gId = interaction.options.getString('guildid');
        const tier = interaction.options.getString('tier');
        const expires = new Date();
        expires.setDate(expires.getDate() + 28);

        await ServerConfig.findOneAndUpdate(
          { guildId: gId },
          { premium: true, premiumTier: tier, premiumExpiresAt: expires, 'pendingTxn.status': 'approved' },
          { upsert: true }
        );

        return interaction.reply({ content: '🎉 **Server ID ' + gId + ' APPROVED for ' + tier.toUpperCase() + ' (28 Days)!**' });
      }

      if (interaction.commandName === 'reject-premium') {
        if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) return interaction.reply({ content: '❌ Admin only.', ephemeral: true });
        const gId = interaction.options.getString('guildid');

        await ServerConfig.findOneAndUpdate(
          { guildId: gId },
          { premium: false, premiumTier: 'free', 'pendingTxn.status': 'none', 'pendingTxn.utr': '' },
          { upsert: true }
        );

        return interaction.reply({ content: '❌ **Server ID ' + gId + ' has been reset to FREE tier.**' });
      }

      if (interaction.commandName === 'ob') {
        const sub = interaction.options.getSubcommand();
        if (sub === 'dc') {
          const config = await ServerConfig.findOne({ guildId: interaction.guild.id });
          if (!config || !config.premium || config.premiumTier !== 'ultimate') {
            return interaction.reply({ content: '👑 **Premium Locked:** Auto Server Builder requires **Ultimate Plan (₹199 / 28 Days)**.', ephemeral: true });
          }
          await interaction.deferReply();
          const result = await executeFullServerSetup(interaction.guild);
          return interaction.editReply(result);
        }
      }
    }
  } catch (e) {
    console.error(e);
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log('🌐 Obsidian Suite LIVE at http://localhost:' + PORT);
});

client.login(process.env.DISCORD_TOKEN);