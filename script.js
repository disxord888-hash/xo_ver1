document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const setupPanel = document.getElementById('setup-panel');
    const gameStatus = document.getElementById('game-status');
    const gameMain = document.getElementById('game-main');
    const gameFooter = document.getElementById('game-footer');
    const board = document.getElementById('board');
    const turnSymbol = document.getElementById('turn-symbol');
    const turnText = document.getElementById('turn-text');
    const turnIndicator = document.getElementById('turn-indicator');
    const scoreBoard = document.getElementById('score-board');
    const resultModal = document.getElementById('result-modal');
    const resultText = document.getElementById('result-text');

    // Inputs & Online UI
    const inputPlayers = document.getElementById('input-players');
    const inputSize = document.getElementById('input-size');
    const inputWinCount = document.getElementById('input-win-count');
    const myPeerIdDisplay = document.getElementById('my-peer-id');
    const destPeerIdInput = document.getElementById('dest-peer-id');
    const onlineStatusText = document.getElementById('online-status');
    const symbolPicker = document.getElementById('symbol-picker');
    const symBtns = document.querySelectorAll('.sym-btn');

    // Buttons
    const startBtn = document.getElementById('start-game-btn');
    const connectBtn = document.getElementById('connect-btn');
    const copyIdBtn = document.getElementById('copy-id-btn');
    const resetBtn = document.getElementById('reset-btn');
    const backBtn = document.getElementById('back-to-setup');
    const modalCloseBtn = document.getElementById('modal-close-btn');

    // Game Variables
    let playerCount = 2;
    let gridSize = 3;
    let winCount = 3;
    let currentPlayerIndex = 0;
    let boardState = [];
    let gameActive = false;
    let scores = [];
    let isOnline = false;
    let myPlayerIndex = -1; // For online play: 0 or 1

    const allSymbols = ['○', '×', '△', '□', '◇', '☆', '♡'];
    const allPlayerClasses = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];

    let sessionSymbols = [];
    let sessionClasses = [];
    let selectedSymbolIndex = 0;

    // PeerJS Variables
    let peer = null;
    let conn = null;

    // --- Setup UI ---
    symBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            symBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedSymbolIndex = parseInt(btn.dataset.index);
        });
    });

    // --- PeerJS Setup ---
    function initPeer() {
        peer = new Peer();

        peer.on('open', (id) => {
            myPeerIdDisplay.textContent = id;
            onlineStatusText.textContent = 'IDを取得しました。接続待ち...';

            // Auto-join if URL parameter exists
            const urlParams = new URLSearchParams(window.location.search);
            const joinId = urlParams.get('id') || urlParams.get('join');
            if (joinId) {
                onlineStatusText.textContent = `自動接続中: ${joinId}...`;
                connectToPeer(joinId);
            }
        });

        peer.on('connection', (connection) => {
            if (conn) {
                connection.close();
                return;
            }
            conn = connection;
            setupConnection();
            myPlayerIndex = 0; // Host is Player 1
            onlineStatusText.textContent = '接続されました！設定を送信中...';

            // Host sends their current settings to the joining guest
            setTimeout(() => {
                if (conn && conn.open) {
                    const settings = {
                        players: 2,
                        size: parseInt(inputSize.value),
                        winCount: parseInt(inputWinCount.value),
                        symbols: [selectedSymbolIndex, (selectedSymbolIndex + 1) % 7]
                    };
                    conn.send({ type: 'START_GAME', settings });
                    applySettings(settings);
                    startGameUI();
                }
            }, 500);
        });

        peer.on('error', (err) => {
            console.error(err);
            onlineStatusText.textContent = 'エラー: ' + err.type;
        });
    }

    function setupConnection() {
        conn.on('data', (data) => {
            if (data.type === 'START_GAME') {
                applySettings(data.settings);
                startGameUI();
                myPlayerIndex = 1; // Invited is Player 2
                onlineStatusText.textContent = '対戦中... あなたはプレイヤー2です。';
            } else if (data.type === 'MOVE') {
                processMove(data.row, data.col);
            } else if (data.type === 'RESET') {
                resetCurrentGame(false);
            }
        });

        conn.on('close', () => {
            alert('接続が切れました');
            location.reload();
        });
    }

    function connectToPeer(destId) {
        if (conn) return;
        onlineStatusText.textContent = '接続中...';
        conn = peer.connect(destId);

        conn.on('open', () => {
            setupConnection();
            onlineStatusText.textContent = '接続成功！相手の設定待ち...';
            // settings will come via data 'START_GAME' from host
        });

        conn.on('error', (err) => {
            onlineStatusText.textContent = '接続エラー: ' + err;
        });
    }

    connectBtn.addEventListener('click', () => {
        const destId = destPeerIdInput.value.trim();
        if (destId) connectToPeer(destId);
    });

    copyIdBtn.addEventListener('click', () => {
        const id = myPeerIdDisplay.textContent;
        if (id && id !== 'Connecting...') {
            const inviteUrl = `${window.location.origin}${window.location.pathname}?id=${id}`;
            navigator.clipboard.writeText(inviteUrl);

            const originalText = copyIdBtn.textContent;
            copyIdBtn.textContent = 'OK!';
            setTimeout(() => copyIdBtn.textContent = originalText, 2000);

            alert('招待用URLをコピーしました！相手に送ってください。\n\n' + inviteUrl);
        }
    });

    // --- Game Logic ---

    function applySettings(settings) {
        playerCount = settings.players;
        gridSize = settings.size;
        winCount = settings.winCount;
        isOnline = !!conn;

        sessionSymbols = [];
        sessionClasses = [];

        if (settings.symbols) {
            settings.symbols.forEach(idx => {
                sessionSymbols.push(allSymbols[idx]);
                sessionClasses.push(allPlayerClasses[idx]);
            });
        } else {
            // Local game: Player 1 gets selected, others get remaining
            sessionSymbols.push(allSymbols[selectedSymbolIndex]);
            sessionClasses.push(allPlayerClasses[selectedSymbolIndex]);

            let count = 1;
            for (let i = 0; i < 7 && count < playerCount; i++) {
                if (i === selectedSymbolIndex) continue;
                sessionSymbols.push(allSymbols[i]);
                sessionClasses.push(allPlayerClasses[i]);
                count++;
            }
        }

        boardState = Array(gridSize).fill().map(() => Array(gridSize).fill(''));
        scores = Array(playerCount).fill(0);
        currentPlayerIndex = 0;
        gameActive = true;
    }

    function startGameUI() {
        renderScoreBoard();
        renderBoard();
        updateTurnDisplay();

        setupPanel.classList.add('hidden');
        gameStatus.classList.remove('hidden');
        gameMain.classList.remove('hidden');
        gameFooter.classList.remove('hidden');
    }

    function initLocalGame() {
        applySettings({
            players: parseInt(inputPlayers.value),
            size: parseInt(inputSize.value),
            winCount: parseInt(inputWinCount.value)
        });

        if (winCount > gridSize) {
            alert('勝利条件はグリッドサイズ以下にしてください');
            return;
        }

        startGameUI();
    }

    function renderScoreBoard() {
        scoreBoard.innerHTML = '';
        for (let i = 0; i < playerCount; i++) {
            const item = document.createElement('div');
            item.className = 'score-item';
            item.innerHTML = `
                <span class="label">Player ${i + 1} (${sessionSymbols[i]})</span>
                <span class="value" id="score-p${i}">${scores[i]}</span>
            `;
            scoreBoard.appendChild(item);
        }
    }

    function renderBoard() {
        board.innerHTML = '';
        board.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
        board.style.setProperty('--grid-size', gridSize);

        for (let r = 0; r < gridSize; r++) {
            for (let c = 0; c < gridSize; c++) {
                const cell = document.createElement('div');
                cell.className = 'cell';
                cell.dataset.row = r;
                cell.dataset.col = c;
                cell.addEventListener('click', () => handleCellClick(r, c));
                board.appendChild(cell);
            }
        }
    }

    function handleCellClick(r, c) {
        if (!gameActive || boardState[r][c] !== '') return;

        // Online check
        if (isOnline && currentPlayerIndex !== myPlayerIndex) {
            return; // Not your turn
        }

        if (isOnline) {
            conn.send({ type: 'MOVE', row: r, col: c });
        }

        processMove(r, c);
    }

    function processMove(r, c) {
        const symbol = sessionSymbols[currentPlayerIndex];
        const pClass = sessionClasses[currentPlayerIndex];
        const cellElement = document.querySelector(`[data-row="${r}"][data-col="${c}"]`);

        boardState[r][c] = symbol;
        cellElement.classList.add(pClass);

        if (checkWin(r, c, symbol)) {
            endGame(false);
        } else if (isDraw()) {
            endGame(true);
        } else {
            currentPlayerIndex = (currentPlayerIndex + 1) % playerCount;
            updateTurnDisplay();
        }
    }

    function updateTurnDisplay() {
        turnSymbol.textContent = sessionSymbols[currentPlayerIndex];
        turnSymbol.className = `current-symbol ${sessionClasses[currentPlayerIndex]}`;

        let prefix = "";
        if (isOnline) {
            prefix = (currentPlayerIndex === myPlayerIndex) ? "【あなたの番】 " : "【相手の番】 ";
        }
        turnText.textContent = `${prefix}プレイヤー ${currentPlayerIndex + 1} の番です`;

        // Get color from the class
        const color = getComputedStyle(document.documentElement).getPropertyValue(`--${sessionClasses[currentPlayerIndex]}-color`);
        turnIndicator.style.borderColor = color;
        turnIndicator.style.boxShadow = `0 0 15px ${color}80`;
    }

    function checkWin(row, col, symbol) {
        const directions = [[0, 1], [1, 0], [1, 1], [1, -1]];
        for (let [dr, dc] of directions) {
            let count = 1;
            let winningCells = [[row, col]];
            for (let i = 1; i < winCount; i++) {
                let nr = row + dr * i, nc = col + dc * i;
                if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize && boardState[nr][nc] === symbol) {
                    count++; winningCells.push([nr, nc]);
                } else break;
            }
            for (let i = 1; i < winCount; i++) {
                let nr = row - dr * i, nc = col - dc * i;
                if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize && boardState[nr][nc] === symbol) {
                    count++; winningCells.push([nr, nc]);
                } else break;
            }
            if (count >= winCount) {
                highlightWinners(winningCells);
                return true;
            }
        }
        return false;
    }

    function highlightWinners(cells) {
        cells.forEach(([r, c]) => {
            document.querySelector(`[data-row="${r}"][data-col="${c}"]`).classList.add('winner');
        });
    }

    function isDraw() {
        return boardState.every(row => row.every(cell => cell !== ''));
    }

    function endGame(draw) {
        gameActive = false;
        if (draw) {
            resultText.textContent = '引き分けです！';
        } else {
            resultText.textContent = `プレイヤー ${currentPlayerIndex + 1} の勝利！`;
            scores[currentPlayerIndex]++;
            const scoreEl = document.getElementById(`score-p${currentPlayerIndex}`);
            if (scoreEl) scoreEl.textContent = scores[currentPlayerIndex];
        }

        setTimeout(() => resultModal.classList.add('show'), 500);
    }

    function resetCurrentGame(sendNetwork = true) {
        if (isOnline && sendNetwork) {
            conn.send({ type: 'RESET' });
        }

        boardState = Array(gridSize).fill().map(() => Array(gridSize).fill(''));
        currentPlayerIndex = 0;
        gameActive = true;
        renderBoard();
        updateTurnDisplay();
        resultModal.classList.remove('show');
    }

    function goBack() {
        if (isOnline && !confirm('オンライン対戦を終了しますか？')) return;

        // Reset states
        gameActive = false;
        if (conn) {
            conn.close();
            conn = null;
        }
        isOnline = false;
        myPlayerIndex = -1;

        // UI Reset
        gameStatus.classList.add('hidden');
        gameMain.classList.add('hidden');
        gameFooter.classList.add('hidden');
        setupPanel.classList.remove('hidden');
        resultModal.classList.remove('show');

        onlineStatusText.textContent = peer?.id ? 'ID取得済み。接続待ち...' : 'ID取得中...';
    }

    // Event Listeners
    startBtn.addEventListener('click', initLocalGame);
    resetBtn.addEventListener('click', () => resetCurrentGame(true));
    backBtn.addEventListener('click', goBack);
    modalCloseBtn.addEventListener('click', () => resetCurrentGame(true));

    initPeer();
});
