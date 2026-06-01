import React from 'react';
import { motion } from 'framer-motion';

interface HelpScreenProps {
  onBack: () => void;
}

const TipCard: React.FC<{
  icon: string;
  title: string;
  children: React.ReactNode;
  delay: number;
}> = ({ icon, title, children, delay }) => {
  return (
    <motion.div
      className="bg-surface-dark p-6 rounded-2xl border border-white/10"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
    >
      <div className="flex items-center mb-3">
        <i className={`${icon} text-2xl text-accent-start w-8 text-center`}></i>
        <h3 className="text-lg font-bold text-text-primary ml-3">{title}</h3>
      </div>
      <div className="text-text-secondary text-sm space-y-2">
        {children}
      </div>
    </motion.div>
  );
};


const HelpScreen: React.FC<HelpScreenProps> = ({ onBack }) => {
  return (
    <div className="h-full flex flex-col max-w-md mx-auto">
      <header className="flex items-center p-4 shrink-0">
        <button onClick={onBack} className="p-2 -ml-2 text-text-secondary hover:text-text-primary">
          <i className="fa-solid fa-arrow-left text-2xl"></i>
        </button>
        <h1 className="text-xl font-bold mx-auto text-text-primary text-center">Como Usar o App</h1>
        <div className="w-8"></div>
      </header>
      <main className="flex-grow overflow-y-auto px-4 pb-4 space-y-4">
        <TipCard icon="fa-solid fa-play" title="Iniciando sua Compra" delay={0.1}>
            <p>
                Na tela inicial, toque em <strong className="text-text-primary">"+ Iniciar Nova Compra"</strong>. Isso cria uma nova lista vazia, pronta para receber seus produtos.
            </p>
        </TipCard>
        
        <TipCard icon="fa-solid fa-camera" title="Adicionando Itens com a Câmera" delay={0.2}>
            <p>
                A forma mais rápida de adicionar produtos é usando a câmera do seu celular. Temos dois modos:
            </p>
            <ul className="list-disc list-inside pl-2 space-y-1">
                <li><strong className="text-text-primary">Modo Etiqueta:</strong> Ideal para um produto por vez. Aponte a câmera para a etiqueta de preço e fotografe. A IA tentará ler o nome e o preço para você.</li>
                <li><strong className="text-text-primary">Modo Carrinho:</strong> Tire uma foto de vários produtos no seu carrinho. A IA identificará cada um e você poderá adicionar os preços individualmente.</li>
            </ul>
        </TipCard>

        <TipCard icon="fa-solid fa-comments" title="O Poder do Smart Chat" delay={0.3}>
            <p>
                Prefere digitar ou falar? Use o <strong className="text-text-primary">Smart Chat</strong> clicando no botão flutuante. Você pode:
            </p>
            <ul className="list-disc list-inside pl-2 space-y-1">
                <li><strong className="text-text-primary">Usar Texto:</strong> Digite "3 caixas de leite por 5,29 cada".</li>
                <li><strong className="text-text-primary">Usar a Voz:</strong> Toque no microfone e fale o que quer adicionar.</li>
                <li><strong className="text-text-primary">Enviar Fotos:</strong> Envie fotos de produtos ou etiquetas diretamente no chat.</li>
            </ul>
            <p>O chat é inteligente! Se faltar alguma informação (como o preço), ele vai te perguntar.</p>
        </TipCard>
        
        <TipCard icon="fa-solid fa-list-check" title="Gerenciando sua Lista" delay={0.4}>
            <p>
                Todos os itens adicionados aparecem na tela principal da sua compra. A partir dali, você pode:
            </p>
            <ul className="list-disc list-inside pl-2 space-y-1">
                <li>Ajustar a <strong className="text-text-primary">quantidade</strong> com os botões +/-.</li>
                <li>Tocar no ícone de <strong className="text-text-primary">lápis ✏️</strong> para editar nome, preço ou quantidade.</li>
                <li>Tocar na <strong className="text-text-primary">lixeira 🗑️</strong> para remover um item.</li>
            </ul>
        </TipCard>
        
        <TipCard icon="fa-solid fa-flag-checkered" title="Finalizando e Vendo o Resumo" delay={0.5}>
            <p>
                Terminou as compras? Toque em <strong className="text-red-400">"Encerrar Compra"</strong>. Você verá um resumo completo com todos os itens e o valor total.
            </p>
            <p>
                Essa tela de resumo pode ser facilmente <strong className="text-text-primary">compartilhada</strong> com amigos ou família!
            </p>
        </TipCard>
        
        <TipCard icon="fa-solid fa-chart-pie" title="Analisando Seus Gastos" delay={0.6}>
            <p>
                Na tela inicial, explore os botões de histórico para se tornar um mestre da economia:
            </p>
            <ul className="list-disc list-inside pl-2 space-y-1">
                <li><strong className="text-text-primary">Histórico de Compras:</strong> Veja todas as suas compras passadas em um calendário.</li>
                <li><strong className="text-text-primary">Histórico de Preços:</strong> Descubra se o preço de um produto subiu ou desceu desde sua última compra.</li>
                <li><strong className="text-text-primary">Painel de Gráficos:</strong> Entenda seus gastos por mês, por dia da semana ou por categoria de produto.</li>
            </ul>
        </TipCard>

      </main>
    </div>
  );
};

export default HelpScreen;
