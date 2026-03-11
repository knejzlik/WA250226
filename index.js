document.addEventListener('DOMContentLoaded', () => {
    const BASE_URL = 'http://lmpss3.dev.spsejecna.net/procedure2.php?cmd=';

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

let loadedDrinkTypes = [];

async function fetchAndDisplayHistory(userId) {
    historySection.style.display = 'block';
    historyList.innerHTML = '<li class="empty-msg">Načítám historii...</li>';
    const historyTitle = historySection.querySelector('h3');
    if (historyTitle) {
        historyTitle.textContent = userId ? 'Historie pití' : 'Celkem vypito';
    }

    try {
        let url = `${BASE_URL}getSummaryOfDrinks`;
        if (userId) {
            url += `&userId=${userId}`;
        }
        const res = await fetch(url, {
            method: 'GET',
            credentials: 'include',
            headers: {
                'Authorization': AUTH_HEADER
            }
        });
        if (!res.ok) throw new Error(`Server odpověděl kódem ${res.status}`);
        const historyData = await res.json();
        const summary = Array.isArray(historyData) ? historyData : Object.values(historyData);
        if (summary.length === 0) {
            historyList.innerHTML = `<li class="empty-msg">${userId ? 'Pro tohoto uživatele nebyla nalezena žádná historie.' : 'Zatím nebyly zaznamenány žádné drinky.'}</li>`;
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
        console.error('Chyba při načítání historie:', error);
        historyList.innerHTML = `<li class="empty-msg status-error">Nepodařilo se načíst historii.</li>`;
    }
}

function renderDrinkInputs() {
    drinkInputList.innerHTML = '';
    loadedDrinkTypes.forEach(drink => {
        const item = document.createElement('div');
        item.className = 'drink-input-item';
        item.innerHTML = `
            <label for="drink-${drink.ID}">${drink.typ}</label>
            <div class="amount-control">
                <button type="button" class="btn-amount-minus" data-target-input="drink-${drink.ID}">-</button>
                <input type="number" id="drink-${drink.ID}" data-drink-id="${drink.ID}" min="0" value="0" class="drink-quantity-input">
                <button type="button" class="btn-amount-plus" data-target-input="drink-${drink.ID}">+</button>
            </div>
        `;
        drinkInputList.appendChild(item);
    });
}

async function init() {
    try {
        const [peopleRes, typesRes] = await Promise.all([
            fetch(`${BASE_URL}getPeopleList`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Authorization': AUTH_HEADER
                }
            }),
            fetch(`${BASE_URL}getTypesList`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Authorization': AUTH_HEADER
                }
            })
        ]);
        if (!peopleRes.ok || !typesRes.ok) throw new Error('Chyba při stahování dat ze serveru.');
        const peopleData = await peopleRes.json();
        const typesData = await typesRes.json();
        const peopleList = Object.values(peopleData);
        loadedDrinkTypes = Object.values(typesData);
        populateSelect(userSelect, peopleList, 'Vyber uživatele...', 'ID', 'name');
        userSelect.disabled = false;
        fetchAndDisplayHistory(); 
    } catch (error) {
        showStatus(`Chyba načítání API: ${error.message}`, 'error');
        console.error(error);
    }
}

function populateSelect(selectElement, items, defaultText, valueKey, labelKey) {
    selectElement.innerHTML = `<option value="" disabled selected>${defaultText}</option>`;
    items.forEach(item => {
        const option = document.createElement('option');
        option.value = item[valueKey];
        option.textContent = item[labelKey];
        selectElement.appendChild(option);
    });
}

userSelect.addEventListener('input', () => {
    const userIsSelected = !!userSelect.value;
    submitDrinksBtn.disabled = !userIsSelected;
    if (userIsSelected) {
        renderDrinkInputs();
        fetchAndDisplayHistory(userSelect.value);
    } else {
        drinkInputList.innerHTML = '';
        fetchAndDisplayHistory();
    }
});

drinkInputList.addEventListener('click', (e) => {
    const target = e.target;
    const targetInputId = target.dataset.targetInput;
    if (!targetInputId) return;

    const input = document.getElementById(targetInputId);
    if (!input) return;

    let currentValue = parseInt(input.value, 10) || 0;

    if (target.classList.contains('btn-amount-minus')) {
        if (currentValue > 0) {
            input.value = currentValue - 1;
        }
    } else if (target.classList.contains('btn-amount-plus')) {
        input.value = currentValue + 1;
    }
});

submitDrinksBtn.addEventListener('click', async () => {
    const userId = userSelect.value;
    if (!userId) {
        alert('Musíš vybrat uživatele, než to odešleš!');
        return;
    }

    const drinksPayload = loadedDrinkTypes.map(drinkType => {
        const input = document.getElementById(`drink-${drinkType.ID}`);
        const amount = input ? parseInt(input.value, 10) || 0 : 0;
        return {
            type: drinkType.typ,
            value: amount
        };
    });

    const payload = {
        user: userId,
        drinks: drinksPayload
    };

    const totalAmount = drinksPayload.reduce((sum, drink) => sum + drink.value, 0);
    if (totalAmount === 0) {
        alert('Zadejte množství alespoň u jednoho drinku.');
        return;
    }

    submitDrinksBtn.disabled = true;
    document.getElementById('btn-text').textContent = 'Odesílám...';
    hideStatus();

    try {
        const response = await fetch(`${BASE_URL}saveDrinks`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': AUTH_HEADER
            },
            credentials: 'include',
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(`Server odpověděl kódem ${response.status}`);
        showStatus('Všechny záznamy byly uloženy! 🍻', 'success');
        renderDrinkInputs(); 
        fetchAndDisplayHistory(userId);
    } catch (error) {
        showStatus(`Při ukládání nastala chyba: ${error.message}`, 'error');
    } finally {
        submitDrinksBtn.disabled = false;
        document.getElementById('btn-text').textContent = '🚀 Odeslat zadané drinky';
    }
});

function showStatus(text, type) {
    statusMessage.textContent = text;
    statusMessage.className = `status-message status-${type}`;
    statusMessage.style.display = 'block';
}

function hideStatus() {
    statusMessage.style.display = 'none';
}

init();
});