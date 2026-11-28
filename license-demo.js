(() => {
    "use strict";

    const product = "paid-snippet-license-demo";
    const api = "https://altspace-license-test-api.mljordan2004.workers.dev";

    async function licenseRequest(path, payload) {
        const options = payload ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        } : {};
        const response = await fetch(api + path, options);
        const result = await response.json();
        if (!response.ok && response.status !== 403) throw new Error("License API unavailable");
        return result;
    }


    async function mount(element) {
        const scene = BS.Scene.GetInstance();
        await scene.WaitForUnityLoaded();
        const bridge = BS.PersistFileBridge;
        const position = (element.getAttribute("position") || "").trim().split(/\s+/).map(Number);
        const object = new BS.GameObject({
            name: product,
            localPosition: new BS.Vector3(...(position.length === 3 && position.every(Number.isFinite)
                ? position : [1, 1.5, 2])),
            localScale: new BS.Vector3(0.2, 0.2, 0.2)
        });
        const panel = await object.AddComponent(new BS.UIPanel({ resolution: new BS.Vector2(400, 320) }));
        const layout = new BS.UIVisualElement(panel);
        layout.SetStyles({ paddingTop: 10, paddingLeft: 12, backgroundColor: "#19343C" });
        const status = new BS.UILabel(panel, layout);
        status.SetStyles({ fontSize: 32, color: "#FFFFFF", marginBottom: 8 });

        function button(text) {
            const control = new BS.UIButton(panel, layout);
            control.text = text;
            control.SetStyles({ width: 365, height: 60, fontSize: 24 });
            return control;
        }

        const demo = button("Play demo");
        const code = new BS.UITextField(panel, layout);
        code.placeholder = "Owner activation code";
        code.maxLength = 40;
        code.SetStyles({ width: 365, height: 48, fontSize: 22 });
        let enteredCode = "";
        code.OnChange(event => {
            enteredCode = event.value;
        });
        const activate = button("Activate test license");
        const refresh = button("Refresh license");
        let busy = false;
        let record = null;
        let expiryTimer;
        let plays = 0;

        function remainingTrialTime() {
            // Some headset runtimes suspend the monotonic clock during sleep.
            return Math.min(record.monotonicDeadline - performance.now(), record.wallDeadline - Date.now());
        }

        function canPlay() {
            return Boolean(record && (record.active === true || remainingTrialTime() > 0));
        }

        function showState(message) {
            clearTimeout(expiryTimer);
            demo.enabled = canPlay();
            status.text = message || (record?.active === true ? "Activated" :
                demo.enabled ? "Trial" : record ? "Locked" : "Waiting for world owner");
            if (demo.enabled && record.active !== true) {
                expiryTimer = setTimeout(() => showState(), Math.max(0, remainingTrialTime()));
            }
        }

        async function update(write) {
            if (busy) return;
            busy = true;
            clearTimeout(expiryTimer);
            record = null;
            demo.enabled = false;
            activate.enabled = false;
            code.isReadOnly = true;
            refresh.enabled = false;
            status.text = "Checking license…";
            try {
                const info = await bridge.info(scene);
                if (!info.worldId || !info.url) throw new Error("Published world required");

                const host = new URL(info.url).hostname;
                const world = /^([a-f0-9]{6})\.worldspace\.host$/.exec(host)?.[1];
                if (!world) throw new Error("Unsupported world address");
                const payload = { product, world };
                const owner = info.canWrite === true;
                let license = await licenseRequest("/status?" + new URLSearchParams(payload));
                if (!license.active && license.trialEndsAt == null && owner) {
                    const challenge = await licenseRequest("/trial/challenge", payload);
                    license = challenge;
                    if (challenge.ticket) {
                        await bridge.set(scene, challenge.file, challenge.nonce);
                        license = await licenseRequest("/trial/start", { ...payload, ticket: challenge.ticket });
                    }
                    if (license.error) throw new Error("Trial verification failed");
                }
                if (license.active === true) {
                    record = { active: true };
                } else if (Number.isFinite(license.trialEndsAt) && Number.isFinite(license.serverNow)) {
                    const remaining = Math.max(0, license.trialEndsAt - license.serverNow);
                    record = {
                        monotonicDeadline: performance.now() + remaining,
                        wallDeadline: Date.now() + remaining
                    };
                }
                let message;
                if (write && owner && record?.active !== true) {
                    const entered = String(enteredCode || code.value || "").trim();
                    if (!entered) {
                        message = "Enter a test code";
                    } else {
                        const challenge = await licenseRequest("/challenge", { ...payload, code: entered });
                        let activation = challenge;
                        if (challenge.ticket) {
                            await bridge.set(scene, challenge.file, challenge.nonce);
                            activation = await licenseRequest("/activate", { ...payload, ticket: challenge.ticket });
                        }
                        if (activation.active === true) {
                            record = { active: true };
                            enteredCode = "";
                            code.value = "";
                        } else {
                            const reason = activation.error === "ownership_not_verified" ?
                                "Ownership proof not found" : "Test code rejected";
                            message = (canPlay() ? "Trial" : "Locked") + " · " + reason;
                        }
                    }
                }

                activate.enabled = owner && record?.active !== true;
                code.isReadOnly = !activate.enabled;
                showState(message);
            } catch (error) {
                record = null;
                showState("Service unavailable");
                console.warn("[License demo] License check failed", error);
            } finally {
                refresh.enabled = true;
                busy = false;
            }
        }

        function checkAfterWake() {
            if (!busy && record && record.active !== true) showState();
        }

        window.addEventListener("focus", checkAfterWake);
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden) checkAfterWake();
        });

        demo.OnClick(() => {
            if (!canPlay()) {
                if (!busy) showState();
                return;
            }
            plays += 1;
            demo.text = "Demo plays: " + plays;
        });
        activate.OnClick(() => update(true));
        refresh.OnClick(() => update(false));
        await update(false);
    }

    window.addEventListener("bs-loaded", () => {
        const element = document.querySelector('bs-snippet[name="paid-snippet-license-demo"]');
        if (!element) return;
        mount(element).catch(error => console.warn("[License demo] Could not mount", error));
    }, { once: true });
})();
