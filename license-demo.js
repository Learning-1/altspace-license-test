(() => {
    "use strict";

    const product = "paid-snippet-license-demo";
    const file = "paid_snippet_license_demo_v2";
    const testWorld = "https://31773b.worldspace.host";
    const testCode = "QUEST-DEMO-31773B";
    const trialMilliseconds = 60_000;

    function normalizeCode(value) {
        return String(value ?? "").toUpperCase().replace(/[\s\-\u2010-\u2015\u2212]/g, "");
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

        function canPlay() {
            return Boolean(record && (record.active === true || Date.now() < record.expiresAt));
        }

        function showState(message) {
            clearTimeout(expiryTimer);
            demo.enabled = canPlay();
            status.text = message || (record?.active === true ? "Activated" :
                demo.enabled ? "Trial" : record ? "Locked" : "Waiting for world owner");
            if (demo.enabled && record.active !== true) {
                expiryTimer = setTimeout(() => showState(), record.expiresAt - Date.now());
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

                const text = await bridge.get(scene, file);
                const saved = text ? JSON.parse(text) : null;
                if (saved?.product === product && saved.worldId === info.worldId &&
                    Number.isFinite(saved.expiresAt) && typeof saved.active === "boolean") {
                    record = saved;
                }
                const owner = info.canWrite === true;
                if (!record && owner) {
                    const trial = { product, worldId: info.worldId, expiresAt: Date.now() + trialMilliseconds, active: false };
                    await bridge.set(scene, file, JSON.stringify(trial));
                    record = trial;
                }
                let message;
                if (write && owner && !record.active) {
                    if (new URL(info.url).origin === testWorld && code.value?.trim() === testCode) {
                    if (new URL(info.url).origin === testWorld && enteredCode?.trim().toUpperCase() === testCode) {
                    const entered = normalizeCode(enteredCode || code.value);
                    const inTestWorld = new URL(info.url).origin === testWorld;
                    if (inTestWorld && entered === normalizeCode(testCode)) {
                        const activated = { ...record, active: true };
                        await bridge.set(scene, file, JSON.stringify(activated));
                        record = activated;
                        enteredCode = "";
                        code.value = "";
                    } else {
                        message = canPlay() ? "Trial · code rejected" : "Locked · code rejected";
                        const state = canPlay() ? "Trial" : "Locked";
                        const reason = !inTestWorld ? "code is for world 31773b" :
                            entered ? "code does not match" : "no code was received";
                        message = state + " · " + reason;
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
})();
