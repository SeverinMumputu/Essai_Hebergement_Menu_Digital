
    // ===== Modèle =====
    const STATUS = {
      RECEIVED: 'RECEIVED', // en attente de réponse (base)
      PREPARING: 'PREPARING',
      COMPLETED: 'COMPLETED',
      OUT_OF_STOCK: 'OUT_OF_STOCK'
    };

    const statusLabel = {
      [STATUS.RECEIVED]: 'Commande reçue',
      [STATUS.PREPARING]: 'En préparation',
      [STATUS.COMPLETED]: 'Terminée',
      [STATUS.OUT_OF_STOCK]: 'Rupture de stock'
    };

    /** Structure d'une commande
     * {
     *  id: string,
     *  table: string|number,
     *  items: [{ dish: string, qty: number, unit: number, total: number, comment?: string, accomp?: string[] }],
     *  status: STATUS,
     *  createdAt: number (ms),
     *  meta?: { from: 'menu-page' | 'firebase' | 'debug' }
     * }
     */
    const store = {
      byId: new Map(),
      orderIds: [],
      counters: { total: 0, pending: 0, preparing: 0, completed: 0, oos: 0 }
    };

    // ===== Utilitaires =====
    const fmt = new Intl.NumberFormat('fr-FR');
    const money = v => `${fmt.format(v)} FCFA`;
    const pad = n => n.toString().padStart(2, '0');
    function formatTime(ts){ const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
    function formatDate(ts){ const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`; }

    function showToast(msg='Réponse envoyée au client ✔'){
      const el = document.getElementById('toast');
      el.textContent = msg; el.classList.add('show');
      setTimeout(()=> el.classList.remove('show'), 1800);
    }

    // ===== Rendu d'une carte commande =====
    function renderOrderCard(order){
      const wrapper = document.createElement('div');
      wrapper.className = 'order-card';
      wrapper.dataset.id = order.id;

      const itemsPreview = order.items.map(it => `${it.qty}× ${it.dish}`).join(', ');
      const total = order.items.reduce((s,it)=> s + (it.total ?? it.qty * it.unit), 0);

      wrapper.innerHTML = `
        <div class="order-head">
          <div class="table">Table ${order.table}</div>
          <div class="time" title="${formatDate(order.createdAt)}">${formatTime(order.createdAt)}</div>
        </div>
        <div class="order-items">${itemsPreview}</div>
        <div class="order-items meta">Total estimé: <strong>${money(total)}</strong></div>
        <div class="order-actions"></div>
        <div class="order-footer">
          <span>${statusLabel[order.status]}</span>
          <button class="btn ghost" data-action="details">Détails</button>
        </div>
      `;

      const actions = wrapper.querySelector('.order-actions');
      if(order.status === STATUS.RECEIVED){
        actions.appendChild(actionBtn('Confirmer (préparer)', 'ok', () => updateStatus(order.id, STATUS.PREPARING, 'Votre commande est en préparation.')));
        actions.appendChild(actionBtn('Prête', 'primary', () => updateStatus(order.id, STATUS.COMPLETED, 'Votre commande est prête.')));
        actions.appendChild(actionBtn('Rupture', 'danger', () => updateStatus(order.id, STATUS.OUT_OF_STOCK, 'Désolé, article indisponible (rupture).')));
      } else if(order.status === STATUS.PREPARING){
        actions.appendChild(actionBtn('Marquer prête/terminée', 'primary', () => updateStatus(order.id, STATUS.COMPLETED, 'Votre commande est prête.')));
      } else if(order.status === STATUS.OUT_OF_STOCK){
        actions.appendChild(actionBtn('Réactiver (reçue)', 'warn', () => updateStatus(order.id, STATUS.RECEIVED, 'Commande réactivée et reprogrammée.')));
      }

      wrapper.querySelector('[data-action="details"]').addEventListener('click', ()=> openDrawer(order.id));
      return wrapper;
    }

    function actionBtn(text, variant, onClick){
      const b = document.createElement('button');
      b.className = `btn ${variant}`; b.textContent = text; b.addEventListener('click', onClick); return b;
    }

    // ===== Ajout & mise à jour =====
    function addOrder(order){
      if(!order.id) order.id = crypto.randomUUID();
      order.createdAt = order.createdAt ?? Date.now();
      order.status = order.status ?? STATUS.RECEIVED;
      store.byId.set(order.id, order);
      store.orderIds.unshift(order.id);
      store.counters.total += 1;
      recomputeCounters();
      renderAll();
    }

    function updateStatus(id, nextStatus, messageToClient){
      const order = store.byId.get(id); if(!order) return;
      const prev = order.status; if(prev === nextStatus) return;
      order.status = nextStatus;
      // notifier le client (placeholder)
      notifyClient(order, messageToClient);
      recomputeCounters();
      renderAll();
    }

    function notifyClient(order, message){
      console.log('[Notify]', { table: order.table, message });
      showToast('Réponse envoyée au client ✔');
      // Étape 2 (Firebase): envoyer message statut -> client
      // ex: await updateDoc(doc(db, `orders/${order.id}`), { status: order.status, messageToClient: message });
    }

    function recomputeCounters(){
      const counts = { total: store.counters.total, pending: 0, preparing: 0, completed: 0, oos: 0 };
      store.orderIds.forEach(id => {
        const st = store.byId.get(id).status;
        if(st === STATUS.RECEIVED) counts.pending++;
        else if(st === STATUS.PREPARING) counts.preparing++;
        else if(st === STATUS.COMPLETED) counts.completed++;
        else if(st === STATUS.OUT_OF_STOCK) counts.oos++;
      });
      store.counters = counts;
      // maj métriques
      document.getElementById('metric-total').textContent = counts.total;
      document.getElementById('metric-pending').textContent = counts.pending;
      document.getElementById('metric-preparing').textContent = counts.preparing;
      document.getElementById('metric-completed').textContent = counts.completed;
      document.getElementById('metric-oos').textContent = counts.oos;
    }

    // ===== Rendu sections + filtres =====
    const lists = {
      [STATUS.RECEIVED]: document.getElementById('list-received'),
      [STATUS.PREPARING]: document.getElementById('list-preparing'),
      [STATUS.COMPLETED]: document.getElementById('list-completed'),
      [STATUS.OUT_OF_STOCK]: document.getElementById('list-oos'),
    };

    function renderAll(){
      // vider
      Object.values(lists).forEach(el => el.innerHTML = '');

      // Comptes par section visible
      let vis = { received: 0, preparing: 0, completed: 0, oos: 0 };

      const query = {
        received: { term: document.getElementById('search-received').value.trim().toLowerCase(), date: document.getElementById('date-filter-received').value },
        preparing: { term: document.getElementById('search-preparing').value.trim().toLowerCase(), date: document.getElementById('date-filter-preparing').value },
        completed: { term: document.getElementById('search-completed').value.trim().toLowerCase(), date: document.getElementById('date-filter-completed').value },
        oos: { term: document.getElementById('search-oos').value.trim().toLowerCase(), date: document.getElementById('date-filter-oos').value },
      };

      const inDate = (ts, filter) => {
        if(filter === 'all') return true;
        const d = new Date();
        if(filter === 'today'){
          const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
          return ts >= start;
        }
        if(filter === 'last60') return (Date.now() - ts) <= 60*60*1000;
        return true;
      };

      store.orderIds.forEach(id => {
        const order = store.byId.get(id);
        const hay = `${order.table} ${order.items.map(i => i.dish).join(' ')}`.toLowerCase();
        if(order.status === STATUS.RECEIVED){
          const q = query.received; if(!hay.includes(q.term)) return; if(!inDate(order.createdAt, q.date)) return; vis.received++;
          lists[STATUS.RECEIVED].appendChild(renderOrderCard(order));
        }
        if(order.status === STATUS.PREPARING){
          const q = query.preparing; if(!hay.includes(q.term)) return; if(!inDate(order.createdAt, q.date)) return; vis.preparing++;
          lists[STATUS.PREPARING].appendChild(renderOrderCard(order));
        }
        if(order.status === STATUS.COMPLETED){
          const q = query.completed; if(!hay.includes(q.term)) return; if(!inDate(order.createdAt, q.date)) return; vis.completed++;
          lists[STATUS.COMPLETED].appendChild(renderOrderCard(order));
        }
        if(order.status === STATUS.OUT_OF_STOCK){
          const q = query.oos; if(!hay.includes(q.term)) return; if(!inDate(order.createdAt, q.date)) return; vis.oos++;
          lists[STATUS.OUT_OF_STOCK].appendChild(renderOrderCard(order));
        }
      });

      // Badges
      document.getElementById('count-received').textContent = vis.received;
      document.getElementById('count-preparing').textContent = vis.preparing;
      document.getElementById('count-completed').textContent = vis.completed;
      document.getElementById('count-oos').textContent = vis.oos;
    }

    // ===== Détail (drawer) =====
    const drawer = document.getElementById('drawer');
    document.getElementById('close-drawer').addEventListener('click', ()=> drawer.classList.remove('open'));

    function openDrawer(orderId){
      const o = store.byId.get(orderId); if(!o) return;
      document.getElementById('drawer-title').textContent = `Table ${o.table} — ${statusLabel[o.status]}`;
      document.getElementById('drawer-sub').textContent = `Créée le ${formatDate(o.createdAt)} à ${formatTime(o.createdAt)} | #${o.id.slice(0,8)}`;
      const itemsEl = document.getElementById('drawer-items');
      itemsEl.innerHTML = '';
      let total = 0;
      o.items.forEach(it => {
        const row = document.createElement('div'); row.className = 'row';
        const lineTotal = (it.total ?? it.qty * it.unit);
        total += lineTotal;
        const accomp = it.accomp && it.accomp.length ? `<div class="muted">Accompagnements: ${it.accomp.join(', ')}</div>` : '';
        const comment = it.comment ? `<div class="muted">Commentaire: ${it.comment}</div>` : '';
        row.innerHTML = `
          <div>
            <div><strong>${it.dish}</strong> — ${it.qty} × ${money(it.unit)}</div>
            ${accomp}
            ${comment}
          </div>
          <div>${money(lineTotal)}</div>
          <div></div>
        `;
        itemsEl.appendChild(row);
      });
      document.getElementById('drawer-total').textContent = money(total);
      document.getElementById('drawer-note').textContent = '';
      drawer.classList.add('open');
    }

    // ===== Filtres events =====
    ['received','preparing','completed','oos'].forEach(key => {
      const sId = `search-${key}`; const dId = `date-filter-${key}`;
      const s = document.getElementById(sId); const d = document.getElementById(dId);
      if(s) s.addEventListener('input', renderAll);
      if(d) d.addEventListener('change', renderAll);
    });
    document.getElementById('refresh-received').addEventListener('click', () => renderAll());

    // ===== Pont d'intégration (Étape 2 Firebase) =====
    // Expose une fonction globale à appeler quand une nouvelle commande arrive depuis la page menu / Firebase
    window.onNewOrderFromMenu = function(order){ addOrder(order); };

    // Exemple: mise à jour statut depuis Firebase
    window.onOrderStatusUpdate = function(id, status){ updateStatus(id, status, 'Mise à jour'); };

    // Placeholder de connexion Firebase (à remplir en Étape 2)
    function connectFirebaseListeners(){
      // TODO: brancher ici onSnapshot(...) et appeler onNewOrderFromMenu / onOrderStatusUpdate
    }

    // ===== Données de démonstration (peuvent être supprimées) =====
    function demoSeed(){
      const demoOrders = [
        {
          table: 4,
          items: [
            { dish: 'Homos beiruti', qty: 1, unit: 4500, total: 4500, comment: 'Peu d\'huile', accomp: ['Pain libanais'] },
            { dish: 'Ailes de poulet panées', qty: 1, unit: 7000, total: 7000 }
          ],
          status: STATUS.RECEIVED,
          createdAt: Date.now() - 1000 * 60 * 5,
          meta: { from: 'debug' }
        },
        {
          table: 12,
          items: [ { dish: 'Pizza Margarita', qty: 2, unit: 5500, total: 11000, comment: 'Bien cuite' } ],
          status: STATUS.PREPARING,
          createdAt: Date.now() - 1000 * 60 * 20,
          meta: { from: 'debug' }
        },
        {
          table: 7,
          items: [ { dish: 'Salade César', qty: 1, unit: 5500, total: 5500 } ],
          status: STATUS.OUT_OF_STOCK,
          createdAt: Date.now() - 1000 * 60 * 50,
          meta: { from: 'debug' }
        },
        {
          table: 2,
          items: [ { dish: 'Truffle Burger', qty: 1, unit: 7000, total: 7000 } ],
          status: STATUS.COMPLETED,
          createdAt: Date.now() - 1000 * 60 * 90,
          meta: { from: 'debug' }
        }
      ];
      demoOrders.forEach(addOrder);
    }

    // Expose utilitaires debug pour injecter des commandes manuellement depuis la console
    window.DEBUG_createSampleOrder = function(){
      const d = [ 'Homos', 'Fatouche', 'Truffle Burger', 'Pizza 4 Fromages', 'Falafels' ];
      const pick = d[Math.floor(Math.random()*d.length)];
      const qty = Math.floor(Math.random()*3)+1;
      const unit = 3000 + Math.floor(Math.random()*6000);
      onNewOrderFromMenu({ table: Math.floor(Math.random()*15)+1, items: [{ dish: pick, qty, unit, total: unit*qty, comment: '' }] });
    };

    // Init
    demoSeed();
    renderAll();