-- Схема MySQL 8.0.16+ для личного финансового трекера.
-- Открыть в MySQL Workbench и выполнить после подключения к серверу.

CREATE DATABASE IF NOT EXISTS finance_tracker_lab
    CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE finance_tracker_lab;

CREATE TABLE users (
    user_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'USER'
        CHECK (role IN ('USER', 'ADMIN')),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE accounts (
    account_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'RUB'
        CHECK (REGEXP_LIKE(currency, '^[A-Z]{3}$', 'c')),
    initial_balance NUMERIC(14, 2) NOT NULL DEFAULT 0
        CHECK (initial_balance >= 0),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_accounts_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_accounts_user_name
        UNIQUE (user_id, name)
) ENGINE=InnoDB;

CREATE TABLE categories (
    category_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(10) NOT NULL
        CHECK (type IN ('INCOME', 'EXPENSE')),
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT fk_categories_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_categories_owner_name_type
        UNIQUE (user_id, name, type)
) ENGINE=InnoDB;

CREATE TABLE financial_transactions (
    transaction_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT UNSIGNED NOT NULL,
    category_id BIGINT UNSIGNED NOT NULL,
    amount NUMERIC(14, 2) NOT NULL
        CHECK (amount > 0),
    type VARCHAR(10) NOT NULL
        CHECK (type IN ('INCOME', 'EXPENSE')),
    occurred_at DATETIME NOT NULL,
    description VARCHAR(500),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_transactions_account
        FOREIGN KEY (account_id) REFERENCES accounts(account_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_transactions_category
        FOREIGN KEY (category_id) REFERENCES categories(category_id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE budgets (
    budget_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    category_id BIGINT UNSIGNED,
    limit_amount NUMERIC(14, 2) NOT NULL
        CHECK (limit_amount > 0),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,

    CONSTRAINT fk_budgets_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_budgets_category
        FOREIGN KEY (category_id) REFERENCES categories(category_id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_budgets_period
        CHECK (period_end >= period_start)
) ENGINE=InnoDB;

-- Индексы для внешних ключей и типовых запросов отчётов.
CREATE INDEX idx_accounts_user_id
    ON accounts(user_id);

CREATE INDEX idx_categories_user_id
    ON categories(user_id);

CREATE INDEX idx_transactions_account_date
    ON financial_transactions(account_id, occurred_at DESC);

CREATE INDEX idx_transactions_category_date
    ON financial_transactions(category_id, occurred_at DESC);

CREATE INDEX idx_budgets_user_period
    ON budgets(user_id, period_start, period_end);
