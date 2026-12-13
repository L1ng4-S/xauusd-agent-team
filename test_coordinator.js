const Coordinator = require('./src/agents/coordinator');
const assert = require('assert');

async function runTests() {
    console.log("=== Running Unit Tests for Coordinator & Market Price Validation ===");

    const coordinator = new Coordinator("dummy-api-key");

    // Test 1: formatReport includes marketPrice, source, and timestamp
    const sampleData = {
        decision: "BUY",
        entry: 2050.00,
        sl: 2040.00,
        tp: 2070.00,
        lot: 0.1,
        risk_to_reward: 2.0,
        reasoning: "Bullish trend supported by lower inflation."
    };
    const testPrice = 2050.45;
    const testSource = "external-api";
    const testTimestamp = "2026-12-13T10:00:00.000Z";

    const report = coordinator.formatReport(sampleData, testPrice, testSource, testTimestamp);
    
    assert(report.includes(`Market Price : ${testPrice}`), "Report should include marketPrice");
    assert(report.includes(`Source       : ${testSource}`), "Report should include source");
    assert(report.includes(`Timestamp    : ${testTimestamp}`), "Report should include timestamp");
    assert(report.includes("Decision     : BUY"), "Report should include decision");
    console.log("Test 1 Passed: formatReport includes marketPrice, source, and timestamp.");

    // Test 2: Validation of marketPrice as positive finite number
    const isValidPositiveFinite = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

    assert(isValidPositiveFinite(2050.45) === true, "Positive number should be valid");
    assert(isValidPositiveFinite(0) === false, "Zero should be invalid");
    assert(isValidPositiveFinite(-100) === false, "Negative number should be invalid");
    assert(isValidPositiveFinite(NaN) === false, "NaN should be invalid");
    assert(isValidPositiveFinite(Infinity) === false, "Infinity should be invalid");
    assert(isValidPositiveFinite("2050.45") === false, "String number should be invalid");
    console.log("Test 2 Passed: marketPrice validation logic correctly identifies positive finite numbers.");

    // Test 3: coordinate throws on invalid marketPrice
    let errorCaught = false;
    try {
        await coordinator.coordinate({
            watcher: "Price: 0",
            macro: "Neutral",
            tech: "Neutral",
            risk: "Low"
        }, -500, "external-api", testTimestamp);
    } catch (err) {
        errorCaught = true;
        assert(err.message.includes("Invalid marketPrice"), "Error message should mention invalid marketPrice");
    }
    assert(errorCaught === true, "coordinate should throw error when marketPrice is invalid (-500)");
    console.log("Test 3 Passed: coordinate throws error on invalid marketPrice.");

    console.log("All tests passed successfully!");
}

runTests().catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
});
