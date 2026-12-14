const Coordinator = require('./src/agents/coordinator');
const assert = require('assert');

async function runTests() {
    console.log("=== Running Comprehensive Unit Tests for Coordinator & Deterministic Risk Validation ===");

    const coordinator = new Coordinator("dummy-api-key");

    const testPrice = 2050.00;
    const testSource = "external-api";
    const testTimestamp = "2026-12-14T10:00:00.000Z";

    // Test 1: formatReport includes marketPrice, source, and timestamp
    const sampleData = {
        decision: "BUY",
        entry: 2050.00,
        sl: 2040.00,
        tp: 2075.00, // Reward 25, Risk 10 -> RRR = 2.5 (>= 1.5)
        lot: 0.1,
        risk_to_reward: 2.5,
        reasoning: "Bullish trend supported by lower inflation."
    };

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
    console.log("Test 2 Passed: marketPrice validation logic correctly identifies positive finite numbers.");

    // Test 3: coordinate throws on invalid marketPrice
    let errorCaught = false;
    try {
        await coordinator.coordinate({
            watcher: "Price: 0",
            macro: "Neutral",
            tech: "Neutral",
            risk: "Low"
        }, -500, "external-api", testTimestamp, "live", 0, null);
    } catch (err) {
        errorCaught = true;
        assert(err.message.includes("Invalid marketPrice"), "Error message should mention invalid marketPrice");
    }
    assert(errorCaught === true, "coordinate should throw error when marketPrice is invalid (-500)");
    console.log("Test 3 Passed: coordinate throws error on invalid marketPrice.");

    // Test 4: NO SETUP condition when feedMode is not 'live'
    const nonLiveReport = await coordinator.coordinate({
        watcher: "Price: 2050",
        macro: "Bullish",
        tech: "Bullish",
        risk: "Low"
    }, testPrice, testSource, testTimestamp, "cached", 120, null);

    assert(nonLiveReport.includes("Decision     : NO SETUP"), "Non-live feedMode must trigger NO SETUP decision");
    console.log("Test 4 Passed: Non-live feedMode correctly triggers NO SETUP.");

    // Test 5: NO SETUP condition when anomalyWarning is present
    const anomalyReport = await coordinator.coordinate({
        watcher: "Price: 2050",
        macro: "Bullish",
        tech: "Bullish",
        risk: "Low"
    }, testPrice, testSource, testTimestamp, "live", 0, "ANOMALY WARNING: Price shifted by 15%");

    assert(anomalyReport.includes("Decision     : NO SETUP"), "Anomaly warning must trigger NO SETUP decision");
    console.log("Test 5 Passed: Anomaly warning correctly triggers NO SETUP.");

    // Test 6: Mocking model generation content for testing deterministic risk validation (BUY with low RRR < 1.5 -> NO SETUP)
    coordinator.model.generateContent = async () => ({
        response: {
            text: () => JSON.stringify({
                decision: "BUY",
                entry: 2050.00,
                sl: 2045.00, // Risk = 5
                tp: 2055.00, // Reward = 5 -> RRR = 1.0 (< 1.5 minimum)
                lot: 0.1,
                reasoning: "Low RRR test",
                risk_to_reward: 1.0
            })
        }
    });

    const lowRRRReport = await coordinator.coordinate({
        watcher: "Price: 2050",
        macro: "Bullish",
        tech: "Bullish",
        risk: "Low"
    }, testPrice, testSource, testTimestamp, "live", 0, null);

    assert(lowRRRReport.includes("Decision     : NO SETUP"), "RRR < 1.5 must trigger NO SETUP decision");
    console.log("Test 6 Passed: Low RRR (< 1.5) correctly triggers NO SETUP.");

    // Test 7: Mocking model generation for invalid direction consistency (BUY with TP below entry -> NO SETUP)
    coordinator.model.generateContent = async () => ({
        response: {
            text: () => JSON.stringify({
                decision: "BUY",
                entry: 2050.00,
                sl: 2040.00, // Risk = 10
                tp: 2045.00, // TP below entry for BUY is invalid!
                lot: 0.1,
                reasoning: "Invalid direction test",
                risk_to_reward: 0.5
            })
        }
    });

    const invalidDirectionReport = await coordinator.coordinate({
        watcher: "Price: 2050",
        macro: "Bullish",
        tech: "Bullish",
        risk: "Low"
    }, testPrice, testSource, testTimestamp, "live", 0, null);

    assert(invalidDirectionReport.includes("Decision     : NO SETUP"), "Invalid BUY direction (TP < Entry) must trigger NO SETUP");
    console.log("Test 7 Passed: Invalid SL/TP direction consistency correctly triggers NO SETUP.");

    // Test 8: Valid BUY with RRR >= 1.5
    coordinator.model.generateContent = async () => ({
        response: {
            text: () => JSON.stringify({
                decision: "BUY",
                entry: 2050.00,
                sl: 2040.00, // Risk = 10
                tp: 2075.00, // Reward = 25 -> RRR = 2.5 (>= 1.5)
                lot: 0.15,
                reasoning: "Valid trade setup",
                risk_to_reward: 2.5
            })
        }
    });

    const validReport = await coordinator.coordinate({
        watcher: "Price: 2050",
        macro: "Bullish",
        tech: "Bullish",
        risk: "Low"
    }, testPrice, testSource, testTimestamp, "live", 0, null);

    assert(validReport.includes("Decision     : BUY"), "Valid trade setup should keep BUY decision");
    assert(validReport.includes("RRR          : 2.5"), "RRR should be 2.5");
    assert(validReport.includes("Lot          : 0.15"), "Lot should be 0.15");
    console.log("Test 8 Passed: Valid trade setup with RRR >= 1.5 is successfully finalized.");

    console.log("All unit tests passed successfully!");
}

runTests().catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
});
