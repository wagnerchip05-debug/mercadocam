// MercadocCam Premium Plan System
(function() {
  'use strict';

  const PLAN_DURATIONS = {
    Silver: { months: 1 },
    Gold: { months: 3 },
    Platinum: { months: 12 },
    Black: { years: 100 } // Lifetime
  };

  const STORAGE_KEY = 'userPlan';

  function getUserPlan() {
    try {
      const planData = localStorage.getItem(STORAGE_KEY);
      return planData ? JSON.parse(planData) : null;
    } catch (e) {
      console.error("MercadoCamPlan: Failed to parse user plan.", e);
      return null;
    }
  }

  function setUserPlan(planName) {
    if (!PLAN_DURATIONS[planName]) {
      console.error("MercadoCamPlan: Invalid plan name:", planName);
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now);
    const duration = PLAN_DURATIONS[planName];

    if (duration.months) {
      expiresAt.setMonth(expiresAt.getMonth() + duration.months);
    }
    if (duration.years) {
      expiresAt.setFullYear(expiresAt.getFullYear() + duration.years);
    }

    const userPlan = {
      planName: planName,
      premiumStatus: true,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString()
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(userPlan));
    console.log(`MercadoCamPlan: Plan ${planName} activated. Expires at: ${expiresAt.toLocaleString()}`);
    
    // Dispara um evento customizado para que a UI (React) possa reagir à mudança.
    window.dispatchEvent(new CustomEvent('mercadoCamPlanChanged'));
  }

  function isPlanActive() {
    const plan = getUserPlan();
    if (!plan || !plan.premiumStatus || !plan.expiresAt) {
      return false;
    }
    return new Date() < new Date(plan.expiresAt);
  }

  function getLockOverlayCSS() {
    return `
      #mc-lock-overlay {
        position: fixed;
        inset: 0;
        background-color: rgba(12, 27, 58, 0.8);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        opacity: 0;
        animation: mc-fadeIn 0.3s ease-out forwards;
      }
      @keyframes mc-fadeIn { from { opacity: 0; } to { opacity: 1; } }
      .mc-lock-modal {
        background-color: rgba(255, 255, 255, 0.05); /* surface-dark */
        border-radius: 1.5rem; /* 3xl */
        padding: 2rem 1.5rem;
        text-align: center;
        width: 100%;
        max-width: 400px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        transform: scale(0.95);
        opacity: 0;
        animation: mc-scaleIn 0.3s 0.1s ease-out forwards;
      }
      @keyframes mc-scaleIn { from { transform: scale(0.95); opacity: 0; } to { transform: scale(1); opacity: 1; } }
      .mc-lock-title {
        color: #EAF2F9; /* text-primary */
        font-size: 1.5rem;
        font-weight: bold;
        margin-bottom: 0.5rem;
      }
      .mc-lock-text {
        color: rgba(234, 242, 249, 0.75); /* text-secondary */
        margin-bottom: 2rem;
        line-height: 1.6;
      }
      .mc-lock-buttons {
        display: grid;
        gap: 1rem;
      }
      .mc-lock-buttons button {
        width: 100%;
        padding: 1rem;
        border-radius: 1rem; /* 2xl */
        font-weight: bold;
        font-size: 1rem;
        border: 2px solid transparent;
        background-color: rgba(255, 255, 255, 0.05); /* surface-dark */
        color: #EAF2F9; /* text-primary */
        cursor: pointer;
        transition: all 0.2s ease;
        position: relative;
        overflow: hidden;
      }
      .mc-lock-buttons button:hover {
        background-color: rgba(255, 255, 255, 0.1);
        border-color: #00E5FF; /* accent-start */
        box-shadow: 0 0 15px rgba(0, 229, 255, 0.5);
      }
    `;
  }

  function requireActivePlan() {
    // MODO DESENVOLVIMENTO: O bloqueio está desativado.
    // Para ativar, remova a linha "return true;" abaixo. O usuário será bloqueado se o plano estiver inativo.
    return true;

    // --- Lógica de bloqueio (atualmente desativada) ---
    if (isPlanActive()) {
      return true;
    }

    if (document.getElementById('mc-lock-overlay')) {
      return false;
    }
    
    const overlay = document.createElement('div');
    overlay.id = 'mc-lock-overlay';
    overlay.innerHTML = `
      <div class="mc-lock-modal">
        <h2 class="mc-lock-title">Seu plano expirou</h2>
        <p class="mc-lock-text">Para continuar usando o MercadoCam com IA, OCR e lista inteligente, renove seu plano.</p>
        <div class="mc-lock-buttons">
          <button data-plan="Silver">Silver – 1 mês</button>
          <button data-plan="Gold">Gold – 3 meses</button>
          <button data-plan="Platinum">Platinum – 12 meses</button>
          <button data-plan="Black">Black – Vitalício</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const style = document.createElement('style');
    style.textContent = getLockOverlayCSS();
    document.head.appendChild(style);
    
    overlay.addEventListener('click', (e) => {
      const target = e.target;
      if (target.matches('button[data-plan]')) {
        const planName = target.getAttribute('data-plan');
        setUserPlan(planName);
        
        overlay.style.animation = 'mc-fadeOut 0.3s ease-in forwards';
        overlay.addEventListener('animationend', () => {
            overlay.remove();
            style.remove();
            window.location.reload();
        });
      }
    });

    return false; // Bloqueia a ação.
  }
  
  window.MercadoCamPlan = {
    getUserPlan,
    setUserPlan,
    isPlanActive,
    requireActivePlan
  };

})();
