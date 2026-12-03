<?php

declare(strict_types=1);
namespace App\Command;

use App\SubscriptionApi\CustomerMutationLedger;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'app:customer-mutations:bootstrap', description: 'Create shared customer mutation audit storage')]
final class BootstrapCustomerMutationsCommand extends Command
{
    public function __construct(private readonly Connection $connection) { parent::__construct(); }
    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $this->connection->transactional(function (Connection $connection): void {
            $connection->executeQuery("SELECT pg_advisory_xact_lock(hashtext('kiwi_customer_mutations_schema'))");
            $connection->executeStatement(CustomerMutationLedger::SCHEMA);
        });
        $output->writeln('Customer mutation ledger is ready.');
        return Command::SUCCESS;
    }
}
