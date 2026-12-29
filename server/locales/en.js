// @ts-check

export default {
  translation: {
    appName: 'Task Manager',
    fields: {
      firstName: 'First name',
      lastName: 'Last name',
      email: 'Email',
      name: 'Name',
      password: 'Password',
    },
    validation: {
      required: 'Must not be empty',
      users: {
        emailInvalid: 'Invalid email',
        emailTaken: 'This email is already registered',
        passwordLength: 'Must be at least 3 characters',
      },
      statuses: {
        nameTaken: 'Status with this name already exists',
      },
      labels: {
        nameTaken: 'Label with this name already exists',
      },
      tasks: {
        statusNotFound: 'Status not found',
        executorNotFound: 'Executor not found',
        labelNotFound: 'Label not found',
      },
    },
    flash: {
      session: {
        create: {
          success: 'You are logged in',
          error: 'Wrong email or password',
        },
        delete: {
          success: 'You are logged out',
        },
      },
      users: {
        create: {
          error: 'Failed to register',
          success: 'User registered successfully',
        },
        update: {
          error: 'Failed to update user',
          success: 'User updated successfully',
        },
        delete: {
          error: 'Failed to delete user',
          success: 'User deleted successfully',
        },
        denied: 'You cannot update or delete another user',
      },
      statuses: {
        create: {
          error: 'Failed to create status',
          success: 'Status created successfully',
        },
        update: {
          error: 'Failed to update status',
          success: 'Status updated successfully',
        },
        delete: {
          error: 'Failed to delete status',
          success: 'Status deleted successfully',
        },
      },
      tasks: {
        create: {
          error: 'Failed to create task',
          success: 'Task created successfully',
        },
        update: {
          error: 'Failed to update task',
          success: 'Task updated successfully',
        },
        delete: {
          error: 'Only the author can delete a task',
          success: 'Task deleted successfully',
        },
      },
      labels: {
        create: {
          error: 'Failed to create label',
          success: 'Label created successfully',
        },
        update: {
          error: 'Failed to update label',
          success: 'Label updated successfully',
        },
        delete: {
          error: 'Failed to delete label',
          success: 'Label deleted successfully',
        },
      },
      authError: 'Access denied! Please login',
    },
    layouts: {
      application: {
        users: 'Users',
        statuses: 'Statuses',
        labels: 'Labels',
        tasks: 'Tasks',
        signIn: 'Login',
        signUp: 'Register',
        signOut: 'Logout',
        copyright: '© Hexlet Ltd, 2021',
      },
    },
    views: {
      session: {
        new: {
          signIn: 'Login',
          submit: 'Login',
        },
      },
      users: {
        id: 'ID',
        fullName: 'Full name',
        email: 'Email',
        createdAt: 'Created at',
        actions: 'Actions',
        index: {
          title: 'Users',
        },
        new: {
          submit: 'Save',
          signUp: 'Register',
        },
        edit: {
          title: 'Edit user',
          submit: 'Edit',
        },
        buttons: {
          edit: 'Edit',
          delete: 'Delete',
        },
      },
      statuses: {
        id: 'ID',
        name: 'Name',
        createdAt: 'Created at',
        index: {
          title: 'Statuses',
          create: 'Create status',
        },
        new: {
          title: 'Create status',
          submit: 'Create',
        },
        edit: {
          title: 'Edit status',
          submit: 'Edit',
        },
        buttons: {
          edit: 'Edit',
          delete: 'Delete',
        },
      },
      labels: {
        id: 'ID',
        name: 'Name',
        createdAt: 'Created at',
        index: {
          title: 'Labels',
          create: 'Create label',
        },
        new: {
          title: 'Create label',
          submit: 'Create',
        },
        edit: {
          title: 'Edit label',
          submit: 'Edit',
        },
        buttons: {
          edit: 'Edit',
          delete: 'Delete',
        },
      },
      tasks: {
        id: 'ID',
        name: 'Name',
        description: 'Description',
        status: 'Status',
        creator: 'Creator',
        executor: 'Executor',
        label: 'Label',
        labels: 'Labels',
        createdAt: 'Created at',
        index: {
          title: 'Tasks',
          create: 'Create task',
          filter: {
            isCreatorUser: 'Only my tasks',
            submit: 'Show',
          },
        },
        new: {
          title: 'Create task',
          submit: 'Create',
        },
        edit: {
          title: 'Edit task',
          submit: 'Edit',
        },
        buttons: {
          edit: 'Edit',
          delete: 'Delete',
        },
      },
      welcome: {
        index: {
          hello: 'Hello from Hexlet!',
          description: 'Practical programming courses',
          more: 'Learn more',
        },
      },
    },
  },
};
