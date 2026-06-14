const {
    Client,
    GatewayIntentBits,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelType,
    Events
} = require("discord.js");

const { token } = require("./config.json");

// ================= BOT =================

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

// ================= CONFIG =================

const PANEL_CHANNEL_ID = "1515627536657420378";
const CATEGORY_ID = "1500479755860967615";
const MOD_CHANNEL_ID = "1515627077636984902";
const VOICE_BAN_ROLE_ID = "1515627324576628758";

// ================= BAD WORDS =================

const badWords = [
    "cock", "dick", "pussy", "clit", "balls", "nuts",
    "fuck", "blowjob", "wank", "masturbate",
    "shit", "bitch", "cunt", "asshole", "dickhead",
    "damn", "bloody",
    "pee", "poop", "fart", "crap", "piss", "dump"
];

// ================= STORAGE =================

const strikes = new Map();
const voiceBlocked = new Set();
const tempChannels = new Set();

// ================= READY =================

client.once(Events.ClientReady, async () => {
    console.log(`${client.user.tag} is online!`);

    let channel;

    try {
        channel = await client.channels.fetch(PANEL_CHANNEL_ID);
    } catch (err) {
        console.log("❌ Panel channel not found or bot has no access.");
        return;
    }

    const button = new ButtonBuilder()
        .setCustomId("create_vc")
        .setLabel("Create Voice Channel")
        .setStyle(ButtonStyle.Primary);

    const row = new ActionRowBuilder().addComponents(button);

    await channel.send({
        content: "Click the button below to create a voice channel.",
        components: [row]
    });
});

// ================= BUTTON + MODAL =================

client.on(Events.InteractionCreate, async interaction => {

    if (interaction.isButton()) {

        if (interaction.customId === "create_vc") {

            if (voiceBlocked.has(interaction.user.id)) {
                return interaction.reply({
                    content: "You are banned from using voice channels.",
                    ephemeral: true
                });
            }

            const modal = new ModalBuilder()
                .setCustomId("vc_modal")
                .setTitle("Create Voice Channel");

            const nameInput = new TextInputBuilder()
                .setCustomId("name")
                .setLabel("Channel Name")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const limitInput = new TextInputBuilder()
                .setCustomId("limit")
                .setLabel("User Limit (1-99)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            modal.addComponents(
                new ActionRowBuilder().addComponents(nameInput),
                new ActionRowBuilder().addComponents(limitInput)
            );

            return interaction.showModal(modal);
        }
    }

    if (interaction.isModalSubmit()) {

        if (interaction.customId !== "vc_modal") return;

        const name = interaction.fields.getTextInputValue("name");
        const limit = parseInt(interaction.fields.getTextInputValue("limit"));

        if (isNaN(limit) || limit < 1 || limit > 99) {
            return interaction.reply({
                content: "Please enter a number between 1 and 99.",
                ephemeral: true
            });
        }

        const channel = await interaction.guild.channels.create({
            name,
            type: ChannelType.GuildVoice,
            userLimit: limit,
            parent: CATEGORY_ID
        });

        tempChannels.add(channel.id);

        if (interaction.member.voice.channel) {
            await interaction.member.voice.setChannel(channel);
        }

        return interaction.reply({
            content: `Voice channel "${name}" created successfully.`,
            ephemeral: true
        });
    }
});

// ================= AUTO MOD =================

client.on("messageCreate", async message => {

    if (message.author.bot) return;
    if (!message.guild) return;

    const content = message.content.toLowerCase();

    const foundWord = badWords.find(word =>
        content.includes(word)
    );

    if (!foundWord) return;

    const userId = message.author.id;

    let userStrikes = strikes.get(userId) || 0;
    userStrikes++;
    strikes.set(userId, userStrikes);

    await message.delete().catch(() => {});

    const modChannel = await message.guild.channels.fetch(MOD_CHANNEL_ID);
    const member = await message.guild.members.fetch(userId);

    if (modChannel) {
        modChannel.send({
            content: `🚨 AutoMod Alert
User: ${message.author.tag}
Word: ${foundWord}
Strikes: ${userStrikes}/9
Message: ${message.content}`
        });
    }

    try {

        // 3 STRIKES = 5 MIN TIMEOUT
        if (userStrikes === 3) {
            await member.timeout(5 * 60 * 1000, "AutoMod 3 strikes");
        }

        // 6 STRIKES = 15 MIN TIMEOUT
        if (userStrikes === 6) {
            await member.timeout(15 * 60 * 1000, "AutoMod 6 strikes");
        }

        // 9 STRIKES = VOICE BAN ROLE
        if (userStrikes >= 9) {

            const role = message.guild.roles.cache.get(VOICE_BAN_ROLE_ID);

            if (role) {
                await member.roles.add(role).catch(() => {});
            }

            voiceBlocked.add(userId);

            if (member.voice.channel) {
                await member.voice.disconnect().catch(() => {});
            }

            if (modChannel) {
                modChannel.send(`⛔ ${message.author.tag} got VOICE CHAT BAN.`);
            }
        }

    } catch (err) {
        console.log(err);
    }
});

// ================= VOICE CLEANUP =================

client.on("voiceStateUpdate", async (oldState, newState) => {

    const userId = newState.id;

    if (voiceBlocked.has(userId)) {
        if (newState.channel) {
            await newState.disconnect().catch(() => {});
        }
    }

    const channel = oldState.channel;

    if (!channel) return;
    if (!tempChannels.has(channel.id)) return;

    if (channel.members.size === 0) {
        tempChannels.delete(channel.id);
        await channel.delete().catch(() => {});
    }
});

// ================= LOGIN =================

client.login(token);