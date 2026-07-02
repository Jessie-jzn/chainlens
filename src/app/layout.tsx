import './globals.css';

export const metadata = {
  title: 'Chainlens',
  description: 'Industry Chain Research',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body
        suppressHydrationWarning
        style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 0 }}
      >
        {children}
      </body>
    </html>
  );
}
