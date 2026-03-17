document.addEventListener('DOMContentLoaded', () => {
    // OPRAVA: Kontrola správné adresy (lmpss3)
    const BASE_URL = 'http://lmpss3.dev.spsejecna.net/procedure2.php?cmd=';
    const OFFLINE_STORAGE_KEY = 'kaficko_offline_queue';
    const CACHE_PEOPLE_KEY = 'kaficko_cached_people';
    const CACHE_TYPES_KEY = 'kaficko_cached_types';

    function make_base_auth(user, password) {
        return "Basic " + btoa(user + ":" + password);
    }
    const username = "coffe";
    const password = "kafe";
    const AUTH_HEADER = make_base_auth(username, password);

    const userSelect = document.getElementById('user-select');
    const submitDrinksBtn = document.getElementById('submit-drinks-btn');
    const drinkInputList = document.getElementById('drink-input-list');
    const statusMessage = document.getElementById('status-message');
    const historySection = document.getElementById('history-section');
    const historyList = document.getElementById('history-list');
    const offlineIndicator = document.getElementById('offline-indicator');

    let loadedDrinkTypes = [];

    // --- NETWORK STATUS ---
    function updateNetworkStatus() {
        if (navigator.onLine) {
            offlineIndicator.style.display = 'none';
            syncOfflineQueue();
        } else {
            offlineIndicator.style.display = 'inline-block';
        }
    }
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    updateNetworkStatus();

    // --- CORE LOGIC ---
    async function init() {
        try {
            // Načtení dat (People + Types)
            const [peopleRes, typesRes] = await Promise.all([
                fetch(`${BASE_URL}getPeopleList`, { 
                    method: 'GET', 
                    credentials: 'include', 
                    headers: { 'Authorization': AUTH_HEADER } 
                }),
                fetch(`${BASE_URL}getTypesList`, { 
                    method: 'GET', 
                    credentials: 'include', 
                    headers: { 'Authorization': AUTH_HEADER } 
                })
            ]);
            
            if (!peopleRes.ok || !typesRes.ok) throw new Error('Server neodpovídá správně.');
            
            const peopleData = await peopleRes.json();
            const typesData = await typesRes.json();
            
            const peopleList = Object.values(peopleData);
            loadedDrinkTypes = Object.values(typesData);

            // LocalStorage Cache
            localStorage.setItem(CACHE_PEOPLE_KEY, JSON.stringify(peopleList));
            localStorage.setItem(CACHE_TYPES_KEY, JSON.stringify(loadedDrinkTypes));

            populateApp(peopleList);
            syncOfflineQueue();

        } catch (error) {
            console.error("Chyba při inicializaci:", error);
            const cachedPeople = JSON.parse(localStorage.getItem(CACHE_PEOPLE_KEY));
            const cachedTypes = JSON.parse(localStorage.getItem(CACHE_TYPES_KEY));
            
            if (cachedPeople && cachedTypes) {
                loadedDrinkTypes = cachedTypes;
                populateApp(cachedPeople);
                showStatus('Režim offline: Používám lokální paměť.', 'warning');
            } else {
                showStatus('Nelze načíst data. Zkontrolujte připojení k internetu.', 'error');
            }
        }
    }

    function populateApp(peopleList) {
        populateSelect(userSelect, peopleList, 'Vyber uživatele...', 'ID', 'name');
        userSelect.disabled = false;
        fetchAndDisplayHistory(); // Načte globální historii (všech)
    }

    // --- OFFLINE SYNC LOGIC ---
    function saveToOfflineQueue(payload) {
        let queue = JSON.parse(localStorage.getItem(OFFLINE_STORAGE_KEY)) || [];
        queue.push({ id: Date.now(), data: payload });
        localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(queue));
    }

    async function syncOfflineQueue() {
        if (!navigator.onLine) return;

        let queue = JSON.parse(localStorage.getItem(OFFLINE_STORAGE_KEY)) || [];
        if (queue.length === 0) return;

        let remainingQueue = [];
        let syncedCount = 0;

        for (let item of queue) {
            try {
                const response = await fetch(`${BASE_URL}saveDrinks`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': AUTH_HEADER },
                    credentials: 'include',
                    body: JSON.stringify(item.data)
                });
                if (!response.ok) throw new Error();
                syncedCount++;
            } catch (err) {
                remainingQueue.push(item);
            }
        }

        localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(remainingQueue));
        if (syncedCount > 0) {
            showStatus(`Synchronizace hotova (${syncedCount} záznamů). 🍻`, 'success');
            fetchAndDisplayHistory(userSelect.value);
        }
    }

    // --- UI & HISTORY ---
    async function fetchAndDisplayHistory(userId = "") {
        if (!navigator.onLine) {
            historyList.innerHTML = '<li class="empty-msg">Historie není v offline režimu dostupná.</li>';
            return;
        }

        historySection.style.display = 'block';
        historyList.innerHTML = '<li class="empty-msg">Načítám...</li>';

        try {
            // Správné sestavení URL pro historii
            let url = `${BASE_URL}getSummaryOfDrinks`;
            if (userId) url += `&userId=${userId}`;

            const res = await fetch(url, { 
                method: 'GET',
                credentials: 'include',
                headers: { 'Authorization': AUTH_HEADER } 
            });

            if (!res.ok) throw new Error(`Status: ${res.status}`);
            
            const historyData = await res.json();
            const summary = Array.isArray(historyData) ? historyData : Object.values(historyData);
            
            if (summary.length === 0) {
                historyList.innerHTML = '<li class="empty-msg">Zatím žádné záznamy.</li>';
                return;
            }

            historyList.innerHTML = '';
            summary.forEach(item => {
                if (Array.isArray(item) && item.length >= 2) {
                    const li = document.createElement('li');
                    li.className = 'drink-item';
                    li.innerHTML = `<span><strong>${item[1]}x</strong> ${item[0]}</span>`;
                    historyList.appendChild(li);
                }
            });
        } catch (error) {
            console.error("Chyba historie:", error);
            historyList.innerHTML = '<li class="empty-msg status-error">Historii se nepodařilo načíst.</li>';
        }
    }

    submitDrinksBtn.addEventListener('click', async () => {
        const userId = userSelect.value;
        const drinksPayload = loadedDrinkTypes.map(drinkType => {
            const input = document.getElementById(`drink-${drinkType.ID}`);
            return { type: drinkType.typ, value: input ? parseInt(input.value, 10) || 0 : 0 };
        });

        const totalAmount = drinksPayload.reduce((sum, drink) => sum + drink.value, 0);
        if (totalAmount === 0) return alert('Zadej aspoň jeden drink!');

        const payload = { user: userId, drinks: drinksPayload };
        
        if (!navigator.onLine) {
            saveToOfflineQueue(payload);
            showStatus('Offline: Uloženo do prohlížeče.', 'warning');
            renderDrinkInputs();
            return;
        }

        try {
            const res = await fetch(`${BASE_URL}saveDrinks`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': AUTH_HEADER },
                credentials: 'include',
                body: JSON.stringify(payload)
            });
            if (!res.ok) throw new Error();
            showStatus('Odesláno! ☕', 'success');
            renderDrinkInputs();
            fetchAndDisplayHistory(userId);
        } catch (e) {
            saveToOfflineQueue(payload);
            showStatus('Chyba serveru. Uloženo lokálně.', 'warning');
        }
    });

    // --- POMOCNÉ FUNKCE ---
    function populateSelect(selectElement, items, defaultText, valueKey, labelKey) {
        selectElement.innerHTML = `<option value="" disabled selected>${defaultText}</option>`;
        items.forEach(item => {
            const option = document.createElement('option');
            option.value = item[valueKey];
            option.textContent = item[labelKey];
            selectElement.appendChild(option);
        });
    }

    function renderDrinkInputs() {
        drinkInputList.innerHTML = '';
        loadedDrinkTypes.forEach(drink => {
            const item = document.createElement('div');
            item.className = 'drink-input-item';
            item.innerHTML = `
                <label>${drink.typ}</label>
                <div class="amount-control">
                    <button type="button" class="btn-amount-minus" data-target-input="drink-${drink.ID}">-</button>
                    <input type="number" id="drink-${drink.ID}" value="0" readonly>
                    <button type="button" class="btn-amount-plus" data-target-input="drink-${drink.ID}">+</button>
                </div>`;
            drinkInputList.appendChild(item);
        });
    }

    userSelect.addEventListener('change', () => {
        if (userSelect.value) {
            submitDrinksBtn.disabled = false;
            renderDrinkInputs();
            fetchAndDisplayHistory(userSelect.value);
        }
    });

    drinkInputList.addEventListener('click', (e) => {
        const id = e.target.dataset.targetInput;
        if (!id) return;
        const input = document.getElementById(id);
        let val = parseInt(input.value);
        if (e.target.classList.contains('btn-amount-plus')) input.value = val + 1;
        if (e.target.classList.contains('btn-amount-minus') && val > 0) input.value = val - 1;
    });

    function showStatus(text, type) {
        statusMessage.textContent = text;
        statusMessage.className = `status-message status-${type}`;
        statusMessage.style.display = 'block';
    }

    init();
});