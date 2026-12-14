const assert = require('assert');
const { 
    isAuthorized, 
    checkRateLimit, 
    handleUpdate, 
    getAllowedChatIds, 
    resetRateLimits,
    getUserProfile,
    updateUserProfile,
    encryptText,
    decryptText,
    maskApiKey,
    getSetupWizardMarkup,
    pendingInputMap
} = require('./src/telegram_bot');

async function runTelegramBotTests() {
    console.log("=== Running Comprehensive Unit Tests for Telegram Bot (Wizard, BYOK, Encryption & Profile Storage) ===\n");

    resetRateLimits();

    // Test 1: Allowed Chat IDs & Private Access Control
    process.env.ALLOWED_CHAT_IDS = "11111,22222";
    const allowed = getAllowedChatIds();
    assert.deepStrictEqual(allowed, ["11111", "22222"], "Should correctly parse comma-separated ALLOWED_CHAT_IDS");

    assert.strictEqual(isAuthorized("11111"), true, "Chat ID 11111 should be authorized");
    assert.strictEqual(isAuthorized("22222"), true, "Chat ID 22222 should be authorized");
    assert.strictEqual(isAuthorized("99999"), false, "Chat ID 99999 (unauthorized) should be rejected");

    console.log("Test 1 Passed: Private access control and ALLOWED_CHAT_IDS parsing work correctly.");

    // Test 2: Rate Limit / Cooldown logic
    resetRateLimits();
    const testChatId = "33333";
    const firstCheck = checkRateLimit(testChatId, 2000);
    assert.strictEqual(firstCheck, true, "First action should pass rate limit check");

    const secondCheck = checkRateLimit(testChatId, 2000);
    assert.strictEqual(secondCheck, false, "Immediate second action should be rate limited");

    console.log("Test 2 Passed: Rate limit and cooldown logic work correctly.");

    // Test 3: Encryption, Decryption & Masking API Keys
    const testKey = "AIzaSyTestApiKey1234567890abcdef";
    const encrypted = encryptText(testKey);
    assert.notStrictEqual(encrypted, testKey, "Encrypted text should differ from raw key");
    assert.ok(encrypted.includes(':'), "Encrypted text should contain iv and ciphertext separated by colon");

    const decrypted = decryptText(encrypted);
    assert.strictEqual(decrypted, testKey, "Decrypted text should match original raw key");

    const masked = maskApiKey(testKey);
    assert.strictEqual(masked, "••••cdef", "API key masking should show 4 characters with bullets");
    assert.strictEqual(maskApiKey("short"), "••••hort", "Masking short keys should work");
    assert.strictEqual(maskApiKey(""), "(Tidak disetel / Default)", "Empty key masking should return default label");

    console.log("Test 3 Passed: Encryption, decryption, and API key masking work correctly.");

    // Test 4: Per-User Profile Storage & Setup Wizard Markup
    resetRateLimits();
    const profileChatId = "11111";
    updateUserProfile(profileChatId, {
        sessionSchedule: "all",
        riskProfile: "conservative",
        notificationMode: "strong_and_journal"
    });

    const profile = getUserProfile(profileChatId);
    assert.strictEqual(profile.sessionSchedule, "all", "Session schedule should be updated");
    assert.strictEqual(profile.riskProfile, "conservative", "Risk profile should be updated");
    assert.strictEqual(profile.notificationMode, "strong_and_journal", "Notification mode should be updated");

    const wizard = getSetupWizardMarkup(profile);
    assert.ok(wizard.text.includes("Semua Sesi"), "Wizard text should show session schedule");
    assert.ok(wizard.text.includes("Konservatif"), "Wizard text should show risk profile");
    assert.ok(wizard.reply_markup && wizard.reply_markup.inline_keyboard.length > 0, "Wizard should include inline keyboard buttons");

    console.log("Test 4 Passed: Per-user profile storage and setup wizard generation work correctly.");

    // Test 5: BYOK API Key Input & Telegram Message Deletion
    resetRateLimits();
    let sentMessages = [];
    let deletedMessages = [];

    const mockSendMessage = async (token, chatId, text, markup) => {
        sentMessages.push({ chatId, text, markup });
    };

    const mockDeleteMessage = async (token, chatId, messageId) => {
        deletedMessages.push({ chatId, messageId });
        return true;
    };

    // Simulate user triggering API key input prompt
    pendingInputMap.set(profileChatId, 'gemini');
    assert.strictEqual(pendingInputMap.has(profileChatId), true, "Pending input map should have chat ID");

    // Simulate user sending API key message
    const apiKeyMessageUpdate = {
        message: {
            chat: { id: profileChatId },
            message_id: 888,
            text: "AIzaSyCustomKey99999"
        }
    };

    await handleUpdate(apiKeyMessageUpdate, "dummy-token", "dummy-key", mockSendMessage, async () => {}, mockDeleteMessage);

    assert.strictEqual(deletedMessages.length, 1, "User's message containing API key should be deleted");
    assert.strictEqual(deletedMessages[0].messageId, 888, "Deleted message ID should match");
    assert.strictEqual(pendingInputMap.has(profileChatId), false, "Pending input should be cleared after input");

    const updatedProfile = getUserProfile(profileChatId);
    const decryptedCustomKey = decryptText(updatedProfile.geminiApiKeyEnc);
    assert.strictEqual(decryptedCustomKey, "AIzaSyCustomKey99999", "Custom Gemini API key should be securely stored and decrypted");

    console.log("Test 5 Passed: BYOK API key input and deleteMessage work correctly.");

    // Test 6: Unauthorized User Rejection
    resetRateLimits();
    sentMessages = [];
    const unauthorizedUpdate = {
        message: {
            chat: { id: "99999" },
            text: "/start"
        }
    };

    await handleUpdate(unauthorizedUpdate, "dummy-token", "dummy-key", mockSendMessage, async () => {}, mockDeleteMessage);
    assert.strictEqual(sentMessages.length, 1, "Should send rejection message");
    assert.ok(sentMessages[0].text.includes("Akses Ditolak"), "Message should indicate access denied");

    console.log("Test 6 Passed: Unauthorized users receive access denied response.");

    console.log("\nAll Telegram Bot unit tests passed successfully!");
}

runTelegramBotTests().catch(err => {
    console.error("Telegram bot test failed:", err);
    process.exit(1);
});
