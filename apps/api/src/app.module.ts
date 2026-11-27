import { Module } from "@nestjs/common";
import { TodosModule } from "./todos/todos.module";
import { SentryModule, SentryGlobalFilter } from "@sentry/nestjs/setup";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { DatabaseModule } from "./db/database.module";
import { AuthModule } from "./auth/auth.module";
import { ClientsModule } from "./clients/clients.module";
import { ProjectsModule } from "./projects/projects.module";
import { TimeEntriesModule } from "./time-entries/time-entries.module";
import { UsersModule } from "./users/users.module";
import { DocumentsModule } from "./documents/documents.module";
import { ExpensesModule } from "./expenses/expenses.module";
import { ProjectExpensesModule } from "./project-expenses/project-expenses.module";
import { UserExpensesModule } from "./user-expenses/user-expenses.module";
import { MilestonesModule } from "./milestones/milestones.module";
import { ContactsModule } from "./contacts/contacts.module";
import { ProjectContactsModule } from "./project-contacts/project-contacts.module";
import { TasksModule } from "./tasks/tasks.module";
import { ProjectUserRatesModule } from "./project-user-rates/project-user-rates.module";
import { QuickbooksModule } from "./quickbooks/quickbooks.module";
import { GoogleDriveModule } from "./google-drive/google-drive.module";
import { ProjectNotesModule } from "./project-notes/project-notes.module";
import { InvoicesModule } from "./invoices/invoices.module";
import { WebhooksModule } from "./webhooks/webhooks.module";
import { PayPeriodLocksModule } from "./pay-period-locks/pay-period-locks.module";
import { AuthGuard } from "./auth/auth.guard";
import { TimeRemindersModule } from "./time-reminders/time-reminders.module";

@Module({
  imports: [
    SentryModule.forRoot(),
    DatabaseModule,
    AuthModule,
    ClientsModule,
    ProjectsModule,
    TimeEntriesModule,
    UsersModule,
    DocumentsModule,
    ExpensesModule,
    ProjectExpensesModule,
    UserExpensesModule,
    MilestonesModule,
    ContactsModule,
    ProjectContactsModule,
    TasksModule,
    TodosModule,
    ProjectUserRatesModule,
    QuickbooksModule,
    GoogleDriveModule,
    ProjectNotesModule,
    InvoicesModule,
    WebhooksModule,
    PayPeriodLocksModule,
    TimeRemindersModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: SentryGlobalFilter },
    { provide: APP_GUARD, useExisting: AuthGuard },
  ],
})
export class AppModule {}
